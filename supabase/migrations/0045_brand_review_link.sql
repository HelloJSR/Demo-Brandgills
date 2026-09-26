-- BrandGills — Google review link + QR generator (brand portal).
--
-- The brand's Google "write a review" link and the text printed on its QR
-- poster. No Google API needed — the link is built from the Place ID.
-- Run after 0044_credit_expiry.sql.

alter table public.brand_profiles
  add column if not exists google_review_url text,
  add column if not exists review_qr_headline text;
