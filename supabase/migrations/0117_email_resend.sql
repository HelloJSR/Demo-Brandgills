-- 0117: Email Marketing on Resend.
--  * email_campaigns.html     the designed email (from the email builder), sent instead of the plain body
--  * email_messages.*_at      delivery events reported by Resend's webhook
--  * email_suppressions       addresses that bounced or marked mail as spam: no brand emails them again
--  * email_sending_limits     per-brand daily cap and automatic suspension (admin-managed)
-- Run in the Supabase SQL editor after 0068 / 0104. Safe to run more than once.

alter table public.email_campaigns add column if not exists html text;

alter table public.email_messages add column if not exists sent_at timestamptz;
alter table public.email_messages add column if not exists delivered_at timestamptz;
alter table public.email_messages add column if not exists opened_at timestamptz;
alter table public.email_messages add column if not exists clicked_at timestamptz;
alter table public.email_messages add column if not exists bounced_at timestamptz;
alter table public.email_messages add column if not exists complained_at timestamptz;
create index if not exists email_messages_provider_idx on public.email_messages (provider_message_id) where provider_message_id is not null;
create index if not exists email_messages_brand_sent_idx on public.email_messages (brand_id, sent_at) where sent_at is not null;

-- Platform-wide: once an address hard-bounces or complains, nobody on BrandGills emails it.
create table if not exists public.email_suppressions (
  email text primary key,
  reason text not null check (reason in ('bounce', 'complaint', 'manual')),
  brand_id uuid references public.profiles (id) on delete set null,
  detail text,
  created_at timestamptz not null default now()
);
alter table public.email_suppressions enable row level security;
drop policy if exists "email_suppressions: admins read" on public.email_suppressions;
create policy "email_suppressions: admins read" on public.email_suppressions for select using (public.is_admin());
drop policy if exists "email_suppressions: admins write" on public.email_suppressions;
create policy "email_suppressions: admins write" on public.email_suppressions for all using (public.is_admin()) with check (public.is_admin());

-- A brand without a row gets the default cap (500 a day) and is not suspended.
create table if not exists public.email_sending_limits (
  brand_id uuid primary key references public.profiles (id) on delete cascade,
  daily_limit integer not null default 500 check (daily_limit >= 0),
  suspended boolean not null default false,
  suspended_reason text,
  updated_at timestamptz not null default now()
);
alter table public.email_sending_limits enable row level security;
drop policy if exists "email_sending_limits: team reads" on public.email_sending_limits;
create policy "email_sending_limits: team reads" on public.email_sending_limits for select using (public.acts_for(brand_id) or public.is_admin());
drop policy if exists "email_sending_limits: admins write" on public.email_sending_limits;
create policy "email_sending_limits: admins write" on public.email_sending_limits for all using (public.is_admin()) with check (public.is_admin());
