-- BrandGills — brand discovery lists: shortlist + recently viewed, saved
-- per brand account (was per-browser localStorage). Profile views also feed
-- the "Trending" tab (creators many brands are looking at right now).
-- Run after 0046_campaign_archive.sql.

create table if not exists public.brand_creator_lists (
  brand_id uuid not null references public.profiles (id) on delete cascade,
  creator_id uuid not null references public.profiles (id) on delete cascade,
  list text not null check (list in ('shortlist', 'viewed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (brand_id, list, creator_id)
);

create index if not exists brand_creator_lists_recent_idx on public.brand_creator_lists (brand_id, list, updated_at desc);
create index if not exists brand_creator_lists_trending_idx on public.brand_creator_lists (list, updated_at desc);

alter table public.brand_creator_lists enable row level security;

create policy "brand_creator_lists: brand manages own"
  on public.brand_creator_lists for all
  using (auth.uid() = brand_id)
  with check (auth.uid() = brand_id);
