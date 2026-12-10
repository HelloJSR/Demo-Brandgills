-- BrandGills: archive WiFi guests (Customers → tick guests → Archive).
-- Archived guests stay in the database with their visits, but are left out of
-- the Customers list, groups and offers until they are restored.
-- Safe to run more than once.

alter table public.wifi_guests add column if not exists archived_at timestamptz;
create index if not exists wifi_guests_archived_idx on public.wifi_guests (brand_id) where archived_at is not null;
