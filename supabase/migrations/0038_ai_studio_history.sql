-- BrandGills — AI Content Studio history.
--
-- The studio logs every generation in ai_usage_logs (already used by
-- Admin → AI Usage). This adds what was asked and what came back, so users
-- can reopen, copy and reuse past generations (proposal §4.12 "Store
-- previously generated AI content"). Text is stored in the row; images and
-- videos go to the ai-media bucket (below) and the row keeps their link.
-- Rows are written by the server (service role); the existing
-- "owner reads own" RLS policy lets each user read only their own history.
-- Run after 0037_signup_country.sql.

alter table public.ai_usage_logs
  add column if not exists prompt text,
  add column if not exists output text,
  add column if not exists error text;

-- AI video renders run as a job: the row is written as 'pending' (output =
-- the provider's operation id) and flipped to success/failed when it ends.
alter table public.ai_usage_logs drop constraint if exists ai_usage_logs_status_check;
alter table public.ai_usage_logs
  add constraint ai_usage_logs_status_check check (status in ('success', 'failed', 'pending'));

-- Generated images and videos, so they stay in the user's history. Public
-- read (links open anywhere); only the server (service role) writes.
insert into storage.buckets (id, name, public)
values ('ai-media', 'ai-media', true)
on conflict (id) do nothing;

drop policy if exists "ai-media: public read" on storage.objects;
create policy "ai-media: public read"
  on storage.objects for select
  using (bucket_id = 'ai-media');
