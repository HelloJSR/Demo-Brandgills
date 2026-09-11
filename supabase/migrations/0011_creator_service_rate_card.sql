-- Richer rate-card fields for creator_services: category + platform targeting
-- (mirrors campaign platform tags), an equipment/gear list for credibility,
-- and an optional paid addon, matching the media kit "Packages & Pricing"
-- redesign.
alter table public.creator_services
  add column category text,
  add column platforms text[] not null default '{}',
  add column equipment text[] not null default '{}',
  add column gear_specs text,
  add column addon_label text,
  add column addon_price numeric(12, 2);
