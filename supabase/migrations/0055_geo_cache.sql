-- BrandGills — cache of geocoded place names, so "campaigns near me" doesn't
-- call the geocoder on every page view. Only the server (service role) reads
-- and writes it: RLS is on with no policies.

create table if not exists public.geo_cache (
  query_key text primary key,        -- lower-cased place text (+ "|cc" when a country was part of the lookup)
  lat double precision,              -- null = looked up, nothing found (don't ask again)
  lng double precision,
  label text,
  updated_at timestamptz not null default now()
);

alter table public.geo_cache enable row level security;
