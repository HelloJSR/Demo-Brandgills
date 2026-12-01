-- BrandGills — WiFi Marketing upgrades (after 0087_wifi_marketing.sql).
--
--   wifi_guests.tags / note   the brand's own labels and a note per guest
--   wifi_outlets.setup_steps  how many router setup steps are ticked (0–4)
--   wifi_outlets.poster       the saved poster design for the store
--   wifi_segments             the brand's own guest groups ("Lunch regulars")
--   wifi_offer_sends          every offer sent to a guest, each with its own code
--   wifi_visits_heat()        logins per day, hour and store for the busy-time map
--
-- Brand teams read and write their own rows (acts_for, migration 0051).
-- Run after 0090_creator_referrals.sql.

alter table public.wifi_guests add column if not exists tags text[] not null default '{}';
alter table public.wifi_guests add column if not exists note text check (note is null or char_length(note) <= 500);

alter table public.wifi_outlets add column if not exists setup_steps int not null default 0 check (setup_steps between 0 and 4);
alter table public.wifi_outlets add column if not exists poster jsonb;

create table if not exists public.wifi_segments (
  id uuid primary key default gen_random_uuid(),
  brand_id uuid not null references public.profiles (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  min_visits int not null default 1 check (min_visits between 1 and 1000),
  away_days int not null default 0 check (away_days between 0 and 3650),
  outlet_id uuid references public.wifi_outlets (id) on delete set null,
  consent_only boolean not null default true,
  created_at timestamptz not null default now()
);
create index if not exists wifi_segments_brand on public.wifi_segments (brand_id);

create table if not exists public.wifi_offer_sends (
  id uuid primary key default gen_random_uuid(),
  brand_id uuid not null references public.profiles (id) on delete cascade,
  guest_id uuid references public.wifi_guests (id) on delete cascade,
  -- "miss", "bday", "vip" or the id of one of the brand's offers.
  offer_key text not null check (char_length(offer_key) between 1 and 64),
  offer_name text not null check (char_length(offer_name) between 1 and 80),
  message text not null check (char_length(message) between 1 and 1000),
  -- The guest's own code, so the store can see who used the offer.
  code text not null check (char_length(code) between 4 and 24),
  status text not null default 'queued' check (status in ('queued', 'sent', 'failed', 'used')),
  used_at timestamptz,
  created_at timestamptz not null default now(),
  unique (brand_id, code)
);
create index if not exists wifi_offer_sends_brand_time on public.wifi_offer_sends (brand_id, created_at desc);
create index if not exists wifi_offer_sends_guest on public.wifi_offer_sends (guest_id, created_at desc);

-- Logins per day, hour and store (in the brand's time zone) for the busy-time map.
create or replace function public.wifi_visits_heat(p_brand uuid, p_from timestamptz, p_tz text default 'UTC')
returns table (day date, hour int, outlet_id uuid, visits bigint, "returning" bigint)
language sql stable
as $$
  select (v.created_at at time zone p_tz)::date,
         extract(hour from v.created_at at time zone p_tz)::int,
         v.outlet_id,
         count(*),
         count(*) filter (where v.is_returning)
  from public.wifi_visits v
  where v.brand_id = p_brand and v.created_at >= p_from
  group by 1, 2, 3;
$$;
revoke all on function public.wifi_visits_heat(uuid, timestamptz, text) from public, anon;
grant execute on function public.wifi_visits_heat(uuid, timestamptz, text) to authenticated, service_role;

-- Last login per store, for the store health check.
create or replace function public.wifi_outlet_last_visit(p_brand uuid)
returns table (outlet_id uuid, last_at timestamptz, total bigint)
language sql stable
as $$
  select v.outlet_id, max(v.created_at), count(*)
  from public.wifi_visits v
  where v.brand_id = p_brand and v.outlet_id is not null
  group by 1;
$$;
revoke all on function public.wifi_outlet_last_visit(uuid) from public, anon;
grant execute on function public.wifi_outlet_last_visit(uuid) to authenticated, service_role;

do $$
declare
  t text;
begin
  foreach t in array array['wifi_segments', 'wifi_offer_sends']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists %I on public.%I', t || ': team reads', t);
    execute format('drop policy if exists %I on public.%I', t || ': editors write', t);
    execute format(
      'create policy %I on public.%I for select using (public.acts_for(brand_id) or public.is_admin())',
      t || ': team reads', t
    );
    execute format(
      'create policy %I on public.%I for all using (public.acts_for(brand_id, ''editor'') or public.is_admin()) with check (public.acts_for(brand_id, ''editor'') or public.is_admin())',
      t || ': editors write', t
    );
  end loop;
end;
$$;
