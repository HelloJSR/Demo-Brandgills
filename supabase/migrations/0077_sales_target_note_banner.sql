-- A target can now carry a note for the member and an offer banner (image) the admin uploads.
-- Members already read their own targets (policy "sales_targets: owner reads own"), so they see both.
alter table public.sales_targets add column if not exists note text;
alter table public.sales_targets add column if not exists banner_url text;
