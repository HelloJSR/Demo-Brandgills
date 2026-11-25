-- 0095: a free trial on a membership plan.
-- Admin → Membership Plans → a plan → "Free trial (days)". On the plans page
-- a member can start that plan free for those days, once per account; after
-- that they buy it to keep it. The trial is recorded like a purchase at 0,
-- marked is_trial.
-- Run in the Supabase SQL editor (any time after 0032).

alter table public.membership_plans add column if not exists trial_days integer not null default 0 check (trial_days >= 0 and trial_days <= 365);
alter table public.membership_subscriptions add column if not exists is_trial boolean not null default false;
create index if not exists membership_subscriptions_trial_idx on public.membership_subscriptions (profile_id) where is_trial;
