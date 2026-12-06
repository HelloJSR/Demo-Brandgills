-- Featured creators and brands, picked by the admin (Admin → Featured).
-- Creators already have creator_profiles.featured; brands get the same flag.
-- featured_rank is the admin's order among the featured (1 = shown first;
-- null = after the numbered ones). Featured creators lead the brands' Find
-- Creators list; featured brands' campaigns lead the creators' Find
-- Collaborations list.

alter table public.creator_profiles
  add column if not exists featured_rank integer;

alter table public.brand_profiles
  add column if not exists featured boolean not null default false,
  add column if not exists featured_rank integer;

alter table public.creator_profiles drop constraint if exists creator_profiles_featured_rank_check;
alter table public.creator_profiles
  add constraint creator_profiles_featured_rank_check check (featured_rank is null or featured_rank between 1 and 999);

alter table public.brand_profiles drop constraint if exists brand_profiles_featured_rank_check;
alter table public.brand_profiles
  add constraint brand_profiles_featured_rank_check check (featured_rank is null or featured_rank between 1 and 999);

create index if not exists brand_profiles_featured_idx on public.brand_profiles (featured) where featured;
