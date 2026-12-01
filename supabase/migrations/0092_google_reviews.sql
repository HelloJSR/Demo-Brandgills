-- BrandGills — Google Business Profile & Review Management (proposal 4.19).
--
--   gr_settings     one row per brand: auto-reply rules, AI tone, SEO keywords, alerts
--   gr_connections  the brand's Google Business Profile connection (no secrets)
--   gr_tokens       Google OAuth tokens — server only (RLS on, no policies)
--   gr_locations    the brand's business locations (from Google, or added by hand)
--   gr_reviews      Google reviews per location, with reply, AI draft and analysis
--   gr_requests     "Ask for reviews" campaigns (WhatsApp review requests)
--   gr_feedback     private notes customers leave on the review page
--
-- Brand teams read their rows and editors write them (acts_for, migration
-- 0051). The public review page uses the service role.
-- Run after 0091_wifi_upgrades.sql.

create table if not exists public.gr_settings (
  brand_id uuid primary key references public.profiles (id) on delete cascade,
  rules jsonb not null default '{"five":"auto","four":"approve","three":"approve","low":"manual"}'::jsonb,
  tone text not null default 'warm' check (tone in ('warm', 'pro', 'short')),
  keywords text[] not null default '{}',
  signature text,
  same_language boolean not null default true,
  alert_inapp boolean not null default true,
  alert_email boolean not null default true,
  alert_whatsapp boolean not null default false,
  alert_max_stars int not null default 2 check (alert_max_stars between 1 and 3),
  alert_words boolean not null default true,
  updated_at timestamptz not null default now()
);

create table if not exists public.gr_connections (
  brand_id uuid primary key references public.profiles (id) on delete cascade,
  google_email text,
  account_name text,
  status text not null default 'connected' check (status in ('connected', 'expired', 'disconnected')),
  connected_at timestamptz not null default now(),
  last_sync_at timestamptz,
  last_error text
);

create table if not exists public.gr_tokens (
  brand_id uuid primary key references public.profiles (id) on delete cascade,
  access_token text,
  refresh_token text,
  expires_at timestamptz,
  updated_at timestamptz not null default now()
);

create table if not exists public.gr_locations (
  id uuid primary key default gen_random_uuid(),
  brand_id uuid not null references public.profiles (id) on delete cascade,
  -- "accounts/…/locations/…" for locations that come from Google; null when added by hand.
  google_name text,
  title text not null check (char_length(title) between 1 and 120),
  address text,
  place_id text,
  review_url text,
  lat double precision,
  lng double precision,
  rating numeric(2, 1),
  total_reviews int not null default 0,
  poster jsonb,
  active boolean not null default true,
  synced_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index if not exists gr_locations_brand_google on public.gr_locations (brand_id, google_name) where google_name is not null;
create index if not exists gr_locations_brand on public.gr_locations (brand_id);

create table if not exists public.gr_reviews (
  id uuid primary key default gen_random_uuid(),
  brand_id uuid not null references public.profiles (id) on delete cascade,
  location_id uuid not null references public.gr_locations (id) on delete cascade,
  google_name text not null,
  reviewer_name text,
  reviewer_photo text,
  rating int not null check (rating between 1 and 5),
  comment text,
  reviewed_at timestamptz not null default now(),
  reply text,
  replied_at timestamptz,
  reply_source text check (reply_source is null or reply_source in ('manual', 'ai', 'auto', 'google')),
  draft text,
  draft_tone text,
  sentiment text not null default 'neu' check (sentiment in ('pos', 'neu', 'mix', 'neg')),
  emotion text,
  topics jsonb not null default '[]'::jsonb,
  alert_seen boolean not null default false,
  created_at timestamptz not null default now(),
  unique (brand_id, google_name)
);
create index if not exists gr_reviews_brand_time on public.gr_reviews (brand_id, reviewed_at desc);
create index if not exists gr_reviews_location on public.gr_reviews (location_id, reviewed_at desc);

create table if not exists public.gr_requests (
  id uuid primary key default gen_random_uuid(),
  brand_id uuid not null references public.profiles (id) on delete cascade,
  location_id uuid references public.gr_locations (id) on delete set null,
  audience text not null check (audience in ('wifi', 'loyalty', 'recent')),
  send_when text not null default '2h' check (send_when in ('2h', 'next', 'now')),
  message text not null check (char_length(message) between 1 and 1000),
  recipients int not null default 0,
  status text not null default 'queued' check (status in ('queued', 'sending', 'sent')),
  created_at timestamptz not null default now()
);
create index if not exists gr_requests_brand on public.gr_requests (brand_id, created_at desc);

create table if not exists public.gr_feedback (
  id uuid primary key default gen_random_uuid(),
  brand_id uuid not null references public.profiles (id) on delete cascade,
  location_id uuid references public.gr_locations (id) on delete set null,
  rating int check (rating is null or rating between 1 and 5),
  message text not null check (char_length(message) between 1 and 1000),
  contact text,
  created_at timestamptz not null default now()
);
create index if not exists gr_feedback_brand on public.gr_feedback (brand_id, created_at desc);

-- Tokens: no policies at all, so only the service role can read or write them.
alter table public.gr_tokens enable row level security;

do $$
declare
  t text;
begin
  foreach t in array array['gr_settings', 'gr_connections', 'gr_locations', 'gr_reviews', 'gr_requests', 'gr_feedback']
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
