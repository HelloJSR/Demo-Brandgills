-- BrandGills — separate profile photo (avatar) from the wide cover banner,
-- so creators can set each independently.

alter table public.creator_profiles add column avatar_url text;
