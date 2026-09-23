-- BrandGills — Access Control Center.
--
-- Admin-configured lock points (platform_settings.settings -> 'access')
-- decide what brands and creators can see of each other until they spend
-- credits. This migration adds:
--   * access_unlocks — who unlocked what (per rule + target), and what it cost
--   * unlock_access() — atomic "check balance → debit credits → record
--     unlock" used by the app's server actions (service role only)
--   * chat contact redaction — a trigger that hides phone numbers, e-mails,
--     links and @handles in chat messages unless contact sharing has been
--     unlocked for that collaboration. It lives in the database so it can't
--     be bypassed by writing to chat_messages directly.
-- Run after 0032_admin_portal.sql.

create table if not exists public.access_unlocks (
  profile_id uuid not null references public.profiles (id) on delete cascade,
  rule_key text not null,
  target_id text not null,
  credits_spent integer not null default 0,
  created_at timestamptz not null default now(),
  primary key (profile_id, rule_key, target_id)
);
create index if not exists access_unlocks_rule_target_idx on public.access_unlocks (rule_key, target_id);
create index if not exists access_unlocks_created_idx on public.access_unlocks (created_at desc);

alter table public.access_unlocks enable row level security;
drop policy if exists "access_unlocks: owner + admin read" on public.access_unlocks;
create policy "access_unlocks: owner + admin read" on public.access_unlocks
  for select
  using (auth.uid() = profile_id or public.is_admin());
-- No insert/update policy: rows are only written by unlock_access().

-- ---------------------------------------------------------------------------
-- unlock_access(profile, rule, target, cost)
-- Returns 'unlocked' or 'already_unlocked'; raises 'insufficient_credits'.
-- The cost comes from the app's admin settings; the function is callable by
-- the service role only, never directly by users.
-- ---------------------------------------------------------------------------
create or replace function public.unlock_access(p_profile uuid, p_rule text, p_target text, p_cost integer)
returns text
language plpgsql
security definer set search_path = public
as $$
declare
  balance integer;
begin
  if exists (select 1 from public.access_unlocks where profile_id = p_profile and rule_key = p_rule and target_id = p_target) then
    return 'already_unlocked';
  end if;

  select credits into balance from public.profiles where id = p_profile for update;
  if balance is null then
    raise exception 'profile_not_found';
  end if;
  if p_cost > 0 and balance < p_cost then
    raise exception 'insufficient_credits';
  end if;

  if p_cost > 0 then
    insert into public.credit_transactions (profile_id, type, description, amount, direction)
    values (p_profile, 'access_unlock', 'Unlocked: ' || replace(p_rule, '_', ' '), p_cost, 'debit');
  end if;

  insert into public.access_unlocks (profile_id, rule_key, target_id, credits_spent)
  values (p_profile, p_rule, p_target, greatest(p_cost, 0));
  return 'unlocked';
end;
$$;

revoke all on function public.unlock_access(uuid, text, text, integer) from public, anon, authenticated;
grant execute on function public.unlock_access(uuid, text, text, integer) to service_role;

-- ---------------------------------------------------------------------------
-- Contact redaction for chat
-- ---------------------------------------------------------------------------
create or replace function public.redact_contacts(t text)
returns text
language plpgsql
immutable
as $$
declare
  m text;
begin
  if t is null or t = '' then
    return t;
  end if;
  -- e-mail addresses
  t := regexp_replace(t, '[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}', '[email hidden]', 'g');
  -- links: http(s)://…, www.…, and bare domains like insta.com/xyz
  t := regexp_replace(t, '(https?://|www\.)[^\s]+', '[link hidden]', 'gi');
  t := regexp_replace(t, '\m[A-Za-z0-9-]+\.(com|in|net|org|io|me|co|ae|app|link|ly|gg|tv|info|biz|xyz|store|shop)(/[^\s]*)?\M', '[link hidden]', 'gi');
  -- @handles
  t := regexp_replace(t, '(^|[^A-Za-z0-9])@[A-Za-z0-9._]{2,}', '\1[handle hidden]', 'g');
  -- phone numbers: any run of digits/separators containing 9+ digits
  for m in select (regexp_matches(t, '\+?[0-9][0-9 ().-]{7,}[0-9]', 'g'))[1] loop
    if length(regexp_replace(m, '[^0-9]', '', 'g')) >= 9 then
      t := replace(t, m, '[number hidden]');
    end if;
  end loop;
  return t;
end;
$$;

create or replace function public.redact_chat_message()
returns trigger
language plpgsql
security definer set search_path = public
as $$
declare
  rule jsonb;
  locked boolean;
  collab uuid;
begin
  if new.body is null and new.offer is null then
    return new;
  end if;
  -- BrandGills support notes are never redacted.
  if new.sender_id is not null and exists (select 1 from public.profiles where id = new.sender_id and account_type = 'admin') then
    return new;
  end if;

  select settings -> 'access' -> 'chat_contact' into rule from public.platform_settings where id = true;
  locked := coalesce((rule ->> 'locked')::boolean, true);
  if not locked then
    return new;
  end if;

  select collaboration_id into collab from public.chat_threads where id = new.thread_id;
  if collab is not null and exists (
    select 1 from public.access_unlocks where rule_key = 'chat_contact' and target_id = collab::text
  ) then
    return new;
  end if;

  new.body := public.redact_contacts(new.body);
  if new.offer is not null then
    if new.offer ? 'deliverables' then
      new.offer := jsonb_set(new.offer, '{deliverables}', to_jsonb(public.redact_contacts(new.offer ->> 'deliverables')));
    end if;
    if new.offer ? 'note' then
      new.offer := jsonb_set(new.offer, '{note}', to_jsonb(public.redact_contacts(new.offer ->> 'note')));
    end if;
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- A creator can't apply to a campaign whose brand is still locked for them
-- (enforced here too, so writing to campaign_applications directly through
-- the API can't skip the unlock).
-- ---------------------------------------------------------------------------
-- Runs as the caller (not security definer) so current_user tells a direct
-- end-user write ('authenticated') apart from server/service-role writes.
create or replace function public.enforce_brand_unlock_on_apply()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  ctype text;
  rule_key text;
  locked boolean;
begin
  if public.is_admin() or current_user not in ('authenticated', 'anon') then
    return new;
  end if;
  select campaign_type::text into ctype from public.campaigns where id = new.campaign_id;
  rule_key := case when ctype = 'barter' then 'brand_identity_barter' else 'brand_identity_paid' end;
  select coalesce((settings -> 'access' -> rule_key ->> 'locked')::boolean, true) into locked
  from public.platform_settings where id = true;
  if coalesce(locked, true) and not exists (
    select 1 from public.access_unlocks
    where profile_id = new.creator_id and access_unlocks.rule_key = enforce_brand_unlock_on_apply.rule_key and target_id = new.campaign_id::text
  ) then
    raise exception 'Unlock this campaign''s brand before applying.';
  end if;
  return new;
end;
$$;

drop trigger if exists campaign_applications_brand_unlock on public.campaign_applications;
create trigger campaign_applications_brand_unlock
  before insert on public.campaign_applications
  for each row
  execute function public.enforce_brand_unlock_on_apply();

drop trigger if exists chat_messages_redact_contacts on public.chat_messages;
create trigger chat_messages_redact_contacts
  before insert or update of body, offer on public.chat_messages
  for each row
  execute function public.redact_chat_message();
