-- BrandGills — WiFi Marketing (captive portal) for brands with physical stores.
--
-- A guest scans the store's WiFi QR, joins the WiFi, and the router opens the
-- store's BrandGills login page (/wifi/<store code>). The guest fills the short
-- form the brand designed, and the visit is saved under that store.
--
--   wifi_settings   one row per brand: the login form and its options
--   wifi_outlets    the brand's stores: code, WiFi name/password, router
--   wifi_guests     one row per guest mobile number per brand
--   wifi_visits     every login, linked to the store it happened at
--   wifi_offers     offers the brand set up (birthday, we miss you, …)
--   wifi_reminders  the brand's own notes on the WiFi calendar
--
-- Brand teams read and write their own rows (acts_for, migration 0051). The
-- public login page writes guests and visits with the service role.
--
-- Run after 0086_sales_lead_interested.sql.

create table if not exists public.wifi_settings (
  brand_id uuid primary key references public.profiles (id) on delete cascade,
  fields jsonb not null default '[]'::jsonb,
  welcome_title text,
  welcome_text text,
  session_hours int not null default 2 check (session_hours between 1 and 24),
  remember_days int not null default 30 check (remember_days between 0 and 365),
  after_connect text not null default 'nothing' check (after_connect in ('google_review', 'instagram', 'website', 'nothing')),
  after_url text,
  updated_at timestamptz not null default now()
);

create table if not exists public.wifi_outlets (
  id uuid primary key default gen_random_uuid(),
  brand_id uuid not null references public.profiles (id) on delete cascade,
  -- Printed on the poster and used in the login page link: e.g. MW-4821.
  code text not null unique check (code ~ '^[A-Z]{1,3}-[0-9]{4}$'),
  name text not null check (char_length(name) between 1 and 80),
  city text,
  ssid text not null check (char_length(ssid) between 1 and 32),
  wifi_password text check (wifi_password is null or char_length(wifi_password) between 8 and 63),
  router text not null default 'TP-Link Omada',
  active boolean not null default true,
  created_at timestamptz not null default now()
);
-- Each store of a brand has its own WiFi name, so every store's QR is different.
create unique index if not exists wifi_outlets_brand_ssid on public.wifi_outlets (brand_id, lower(ssid));
create index if not exists wifi_outlets_brand on public.wifi_outlets (brand_id);

create table if not exists public.wifi_guests (
  id uuid primary key default gen_random_uuid(),
  brand_id uuid not null references public.profiles (id) on delete cascade,
  -- Digits only, with country code (E.164 without the +).
  mobile text not null check (mobile ~ '^[1-9][0-9]{7,14}$'),
  name text,
  email text,
  -- Day and month only: "DD/MM".
  birthday text check (birthday is null or birthday ~ '^[0-3][0-9]/[01][0-9]$'),
  answers jsonb not null default '{}'::jsonb,
  consent_offers boolean not null default false,
  visits int not null default 0,
  first_outlet_id uuid references public.wifi_outlets (id) on delete set null,
  last_outlet_id uuid references public.wifi_outlets (id) on delete set null,
  first_seen timestamptz not null default now(),
  last_seen timestamptz not null default now(),
  unique (brand_id, mobile)
);
create index if not exists wifi_guests_brand_seen on public.wifi_guests (brand_id, last_seen desc);

create table if not exists public.wifi_visits (
  id uuid primary key default gen_random_uuid(),
  brand_id uuid not null references public.profiles (id) on delete cascade,
  -- Set to null when a guest's data is deleted: the visit still counts in reports, without a name.
  guest_id uuid references public.wifi_guests (id) on delete set null,
  outlet_id uuid references public.wifi_outlets (id) on delete set null,
  is_returning boolean not null default false,
  form_skipped boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists wifi_visits_brand_time on public.wifi_visits (brand_id, created_at desc);
create index if not exists wifi_visits_guest on public.wifi_visits (guest_id, created_at desc);

create table if not exists public.wifi_offers (
  id uuid primary key default gen_random_uuid(),
  brand_id uuid not null references public.profiles (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  trigger text not null check (trigger in ('first_visit', 'no_visit', 'nth_visit', 'birthday')),
  trigger_n int check (trigger_n is null or trigger_n between 1 and 365),
  channel text not null default 'whatsapp' check (channel in ('whatsapp', 'sms', 'email')),
  message text not null check (char_length(message) between 1 and 1000),
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create index if not exists wifi_offers_brand on public.wifi_offers (brand_id);

create table if not exists public.wifi_reminders (
  id uuid primary key default gen_random_uuid(),
  brand_id uuid not null references public.profiles (id) on delete cascade,
  on_date date not null,
  note text not null check (char_length(note) between 1 and 200),
  created_at timestamptz not null default now()
);
create index if not exists wifi_reminders_brand_date on public.wifi_reminders (brand_id, on_date);

-- ---------------------------------------------------------------------------
-- Visits per day / per hour for the dashboard and statistics (in the brand's
-- time zone). Runs as the caller, so row level security still applies.
-- ---------------------------------------------------------------------------
create or replace function public.wifi_visits_daily(p_brand uuid, p_from timestamptz, p_tz text default 'UTC')
returns table (day date, outlet_id uuid, is_returning boolean, visits bigint)
language sql stable
as $$
  select (v.created_at at time zone p_tz)::date, v.outlet_id, v.is_returning, count(*)
  from public.wifi_visits v
  where v.brand_id = p_brand and v.created_at >= p_from
  group by 1, 2, 3
  order by 1;
$$;

create or replace function public.wifi_visits_hourly(p_brand uuid, p_from timestamptz, p_tz text default 'UTC')
returns table (hour int, visits bigint)
language sql stable
as $$
  select extract(hour from v.created_at at time zone p_tz)::int, count(*)
  from public.wifi_visits v
  where v.brand_id = p_brand and v.created_at >= p_from
  group by 1
  order by 1;
$$;

revoke all on function public.wifi_visits_daily(uuid, timestamptz, text) from public, anon;
revoke all on function public.wifi_visits_hourly(uuid, timestamptz, text) from public, anon;
grant execute on function public.wifi_visits_daily(uuid, timestamptz, text) to authenticated, service_role;
grant execute on function public.wifi_visits_hourly(uuid, timestamptz, text) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Row level security: the brand's team reads, editors and above write, admins
-- see everything. The public login page uses the service role.
-- ---------------------------------------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array['wifi_settings', 'wifi_outlets', 'wifi_guests', 'wifi_visits', 'wifi_offers', 'wifi_reminders']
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
