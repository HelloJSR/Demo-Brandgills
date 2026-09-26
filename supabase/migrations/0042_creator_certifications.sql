-- BrandGills — creator certifications (proposal: awards / certifications on the media kit).
--
-- [{ "title": "...", "issuer": "...", "year": 2025, "url": "https://..." }]
-- Awards are computed by the app from real stats; certifications are what the
-- creator adds themselves. Run after 0041_iban_payouts.sql.

alter table public.creator_profiles
  add column if not exists certifications jsonb not null default '[]'::jsonb;
