-- 0118: Archive for email and WhatsApp campaigns.
-- AI Content Studio → Emails (Campaigns) and → Messaging list each channel's campaigns with an
-- Active / Archived switch. Archiving only hides a campaign from the Active list;
-- nothing is deleted and its numbers stay in the report.
-- Run in the Supabase SQL editor after 0068 (email) and 0065 (WhatsApp). Safe to run more than once.

alter table public.email_campaigns add column if not exists archived_at timestamptz;
alter table public.wa_campaigns add column if not exists archived_at timestamptz;
