-- 0119: Scheduled email campaigns.
-- AI Content Studio → Emails → Send a campaign now asks "When to send": Instant (goes out
-- right away) or Schedule (a date and time). A scheduled campaign waits with status
-- 'scheduled' until /api/cron/email sends it at scheduled_at.
-- Run in the Supabase SQL editor after 0068 (email). Safe to run more than once.

alter table public.email_campaigns add column if not exists scheduled_at timestamptz;

alter table public.email_campaigns drop constraint if exists email_campaigns_status_check;
alter table public.email_campaigns
  add constraint email_campaigns_status_check
  check (status in ('draft', 'scheduled', 'queued', 'sent', 'failed', 'cancelled'));

-- The cron looks up due campaigns by time.
create index if not exists email_campaigns_scheduled_idx
  on public.email_campaigns (scheduled_at)
  where status = 'scheduled';
