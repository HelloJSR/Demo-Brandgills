-- BrandGills — AI Content Studio history.
--
-- The studio logs every generation in ai_usage_logs (already used by
-- Admin → AI Usage). This adds what was asked and what came back, so users
-- can reopen, copy and reuse past generations (proposal §4.12 "Store
-- previously generated AI content"). Images are not stored here — only
-- text output. Rows are written by the server (service role); the existing
-- "owner reads own" RLS policy lets each user read only their own history.
-- Run after 0037_signup_country.sql.

alter table public.ai_usage_logs
  add column if not exists prompt text,
  add column if not exists output text,
  add column if not exists error text;
