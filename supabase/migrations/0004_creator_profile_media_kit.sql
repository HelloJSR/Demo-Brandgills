-- BrandGills — rich creator profile + media kit fields (matches the
-- prototype's cover photo, trust line, and audience insight sections).

alter table public.creator_profiles add column cover_url text;
alter table public.creator_profiles add column trust_line text;
alter table public.creator_profiles add column gender_female_pct numeric(5, 2);
alter table public.creator_profiles add column age_bands jsonb;
alter table public.creator_profiles add column top_cities text[];
