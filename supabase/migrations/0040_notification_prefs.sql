-- BrandGills — per-user notification preferences.
--
-- { "<category>": { "inapp": bool, "email": bool }, ... } — anything
-- missing falls back to the app defaults (lib/notification-prefs.ts).
-- Written by the server (service role) after checking the signed-in user.
-- Run after 0039_deliverable_files.sql.

alter table public.profiles
  add column if not exists notification_prefs jsonb not null default '{}'::jsonb;
