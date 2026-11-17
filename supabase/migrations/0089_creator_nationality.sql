-- BrandGills — creator nationality.
--
-- Creators can add their nationality on their profile (it can differ from the
-- country they live in), and brands can filter Find Creators by it.
-- ISO country code, like profiles.country.
--
-- Independent of 0087 / 0088; safe to run on its own.

alter table public.creator_profiles
  add column if not exists nationality text check (nationality is null or nationality ~ '^[A-Z]{2}$');

create index if not exists creator_profiles_nationality on public.creator_profiles (nationality) where nationality is not null;
