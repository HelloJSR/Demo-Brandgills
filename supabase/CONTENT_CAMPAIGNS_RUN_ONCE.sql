-- BrandGills: AI Content Studio campaign calendar. Paste this whole file into the Supabase SQL Editor and press Run.
-- It is migration 0101. Safe to run more than once. Delete this file afterwards.

-- 0101: AI Content Studio campaign calendar (Brand → AI Content Studio).
--
-- content_campaigns is the brand's campaign plan: one row per planned campaign on
-- any channel (email, social post, WhatsApp, push notification; ads later), with
-- the date it should go out. The calendar also shows the real WhatsApp and Email
-- suite campaigns next to these rows; those stay in their own tables.
--
--   status  draft     → an idea or a draft, not approved yet
--           scheduled → approved for its date
--           sent      → it went out (marked by the brand)
--           failed    → it didn't go out
--   ready   true once someone has reviewed the content ("Ready to send")
--
-- Run in the Supabase SQL editor after 0100. Safe to run more than once.

create table if not exists public.content_campaigns (
  id uuid primary key default gen_random_uuid(),
  brand_id uuid not null references public.profiles (id) on delete cascade,
  channel text not null check (channel in ('email', 'social', 'whatsapp', 'push', 'ads')),
  name text not null check (char_length(name) between 1 and 120),
  brief text check (brief is null or char_length(brief) <= 2000),
  status text not null default 'draft' check (status in ('draft', 'scheduled', 'sent', 'failed')),
  ready boolean not null default false,
  start_at timestamptz not null,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists content_campaigns_brand_start_idx on public.content_campaigns (brand_id, start_at);

-- The brand itself, or its workspace team (viewers read, editors and above write).
-- Admins see everything.
alter table public.content_campaigns enable row level security;
drop policy if exists "content_campaigns: team reads" on public.content_campaigns;
drop policy if exists "content_campaigns: editors write" on public.content_campaigns;
create policy "content_campaigns: team reads" on public.content_campaigns
  for select using (public.acts_for(brand_id) or public.is_admin());
create policy "content_campaigns: editors write" on public.content_campaigns
  for all using (public.acts_for(brand_id, 'editor') or public.is_admin())
  with check (public.acts_for(brand_id, 'editor') or public.is_admin());
