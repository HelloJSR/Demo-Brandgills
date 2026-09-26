-- BrandGills — archive finished campaigns (brand portal).
--
-- Archiving only hides a campaign from the brand's main list; its status,
-- collaborations and history are untouched, so restoring is lossless.
-- Run after 0045_brand_review_link.sql.

alter table public.campaigns
  add column if not exists archived_at timestamptz;
