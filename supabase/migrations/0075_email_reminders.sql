-- Reminder e-mails sent by the daily job (/api/cron/reminders): membership
-- ending, credits expiring, deadlines, unfinished profiles. One row per
-- reminder per person, so the same reminder is never sent twice even if the
-- job runs more than once a day. Server (service role) only. Safe to run again.

create table if not exists public.email_reminders (
  profile_id uuid not null references public.profiles (id) on delete cascade,
  -- What was sent and for what, e.g. "membership-7d:2026-11-30" or "deliverable-due:<id>".
  reminder_key text not null,
  sent_at timestamptz not null default now(),
  primary key (profile_id, reminder_key)
);

alter table public.email_reminders enable row level security;
