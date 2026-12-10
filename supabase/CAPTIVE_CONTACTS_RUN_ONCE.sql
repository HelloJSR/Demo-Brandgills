-- BrandGills: Captive Portal guests → Email + WhatsApp customers (with tags). Paste into the Supabase SQL Editor and press Run.
-- It is migration 0105. Needs Email Marketing (0068), WhatsApp (0065) and Captive Portal (0087, 0091) first. Safe to run more than once.

-- 0105: Captive Portal guests become Email + WhatsApp customers.
-- A WiFi guest who ticked "send me offers" on the Captive Portal login page is added
-- (and kept up to date) as:
--   email_contacts  when they gave an email address   (source 'captive_portal')
--   wa_contacts     always, by their mobile number     (source 'captive_portal')
-- with the tags "Captive Portal", their store name(s) and the brand's own guest tags,
-- so campaigns and the customer lists can filter by them. Tags the brand adds by hand
-- on a contact stay; tags removed from the guest are removed from the contact.
-- A guest who later unticks "send me offers" is unsubscribed / opted out. Someone
-- who unsubscribed is never subscribed again by this.
-- Existing guests are copied over once at the end. Run in the Supabase SQL editor
-- after 0068 (email), 0065 (WhatsApp), 0087 + 0091 (Captive Portal). Safe to run more than once.

begin;

-- 1. New source value 'captive_portal' on both contact lists.
do $$
declare r record;
begin
  for r in
    select c.conrelid::regclass as tbl, c.conname
    from pg_constraint c
    where c.contype = 'c'
      and c.conrelid in ('public.email_contacts'::regclass, 'public.wa_contacts'::regclass)
      and pg_get_constraintdef(c.oid) ilike '%source%'
  loop
    execute format('alter table %s drop constraint %I', r.tbl, r.conname);
  end loop;
end $$;
alter table public.email_contacts add constraint email_contacts_source_check
  check (source in ('manual', 'import', 'creator', 'unsubscribe', 'captive_portal'));
alter table public.wa_contacts add constraint wa_contacts_source_check
  check (source in ('manual', 'import', 'inbound', 'captive_portal'));

-- Email contacts keep the mobile too, so one person's email and WhatsApp rows can be
-- shown together.
alter table public.email_contacts add column if not exists phone text;
create index if not exists email_contacts_phone_idx on public.email_contacts (brand_id, phone);

-- 2. Tag clean-up, the same rules as the app: trimmed, single spaces, 30 letters, no
--    repeats (ignoring case), at most 20.
create or replace function public.clean_contact_tags(list text[])
returns text[] language sql immutable as $$
  select coalesce(array_agg(t order by ord), '{}')
  from (
    select t, ord
    from (
      select distinct on (lower(t)) t, ord
      from (
        select left(regexp_replace(btrim(x), '\s+', ' ', 'g'), 30) as t, ord
        from unnest(coalesce(list, '{}')) with ordinality as u(x, ord)
      ) a
      where t <> ''
      order by lower(t), ord
    ) b
    order by ord
    limit 20
  ) c
$$;

-- The tags a guest brings: "Captive Portal", the store(s) they connected at, their own tags.
create or replace function public.captive_guest_tags(g public.wifi_guests)
returns text[] language sql stable security definer set search_path = public as $$
  select public.clean_contact_tags(
    array['Captive Portal']
    || coalesce((select array_agg(o.name order by o.name) from public.wifi_outlets o
                 where o.id in (g.first_outlet_id, g.last_outlet_id)), '{}')
    || coalesce(g.tags, '{}')
  )
$$;

-- 3. Copies one guest into the customer lists. old_tags = the guest's tags before this
--    change (removed from the contacts), null on first copy.
create or replace function public.sync_captive_guest(g public.wifi_guests, old_tags text[])
returns void language plpgsql security definer set search_path = public as $$
declare
  new_tags text[] := public.captive_guest_tags(g);
  drop_tags text[] := (select coalesce(array_agg(lower(x)), '{}') from unnest(coalesce(old_tags, '{}')) x);
  mail text := lower(btrim(coalesce(g.email, '')));
begin
  if not g.consent_offers then
    -- Said no to offers: stop messages to the contacts this portal added.
    update public.email_contacts set subscribed = false, unsubscribed_at = coalesce(unsubscribed_at, now())
      where brand_id = g.brand_id and source = 'captive_portal' and subscribed
        and (email = mail or (phone is not null and phone = g.mobile));
    update public.wa_contacts set opted_in = false, opted_out_at = coalesce(opted_out_at, now())
      where brand_id = g.brand_id and source = 'captive_portal' and phone = g.mobile and opted_in;
    return;
  end if;

  if mail ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then
    insert into public.email_contacts as c (brand_id, name, email, phone, tags, source)
    values (g.brand_id, nullif(btrim(coalesce(g.name, '')), ''), mail, g.mobile, new_tags, 'captive_portal')
    on conflict (brand_id, email) do update set
      name = coalesce(c.name, excluded.name),
      phone = coalesce(c.phone, excluded.phone),
      tags = public.clean_contact_tags(
        array(select t from unnest(c.tags) t where lower(t) <> all (drop_tags)) || excluded.tags);
  end if;

  insert into public.wa_contacts as c (brand_id, name, phone, tags, source)
  values (g.brand_id, nullif(btrim(coalesce(g.name, '')), ''), g.mobile, new_tags, 'captive_portal')
  on conflict (brand_id, phone) do update set
    name = coalesce(c.name, excluded.name),
    tags = public.clean_contact_tags(
      array(select t from unnest(c.tags) t where lower(t) <> all (drop_tags)) || excluded.tags);
end $$;

create or replace function public.wifi_guest_to_contacts()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform public.sync_captive_guest(
    new,
    case when tg_op = 'UPDATE' then public.captive_guest_tags(old) else null end
  );
  return new;
end $$;

drop trigger if exists wifi_guest_to_contacts on public.wifi_guests;
create trigger wifi_guest_to_contacts
  after insert or update of name, email, tags, consent_offers, first_outlet_id, last_outlet_id
  on public.wifi_guests
  for each row execute function public.wifi_guest_to_contacts();

-- 4. "Sync now" for one brand (the app calls this; the trigger keeps it current after).
create or replace function public.sync_captive_contacts(p_brand uuid)
returns int language plpgsql security definer set search_path = public as $$
declare g public.wifi_guests; n int := 0;
begin
  if not (public.acts_for(p_brand, 'editor') or public.is_admin()) then
    raise exception 'not allowed';
  end if;
  for g in select * from public.wifi_guests where brand_id = p_brand and consent_offers loop
    perform public.sync_captive_guest(g, null);
    n := n + 1;
  end loop;
  return n;
end $$;

revoke all on function public.sync_captive_guest(public.wifi_guests, text[]) from public, anon, authenticated;
revoke all on function public.captive_guest_tags(public.wifi_guests) from public, anon, authenticated;
revoke all on function public.sync_captive_contacts(uuid) from public, anon;
grant execute on function public.sync_captive_contacts(uuid) to authenticated;

-- 5. Copy the guests who already said yes to offers.
do $$
declare g public.wifi_guests;
begin
  for g in select * from public.wifi_guests where consent_offers loop
    perform public.sync_captive_guest(g, null);
  end loop;
end $$;

commit;
