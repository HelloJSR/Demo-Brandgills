-- 0100: Membership plan trials with a card on file (Admin → Membership Plans → Trial).
-- 1. membership_subscriptions.trial_billing: for a trial started with a card, the Stripe
--    customer and saved card, whether it converts to the paid plan when the trial ends,
--    and what happened (converted / payment failed / auto-billing turned off).
-- 2. Payments: a trial bought through Stripe (a paid trial, or a free trial that saves a
--    card) is recorded with purpose "plan_trial".
-- The trial settings themselves live in membership_plans.access (no column needed).
-- Run in the Supabase SQL editor after 0095. Safe to run more than once.

alter table public.membership_subscriptions add column if not exists trial_billing jsonb;

alter table public.razorpay_payments drop constraint if exists razorpay_payments_purpose_check;
alter table public.razorpay_payments
  add constraint razorpay_payments_purpose_check
  check (purpose in ('wallet_topup', 'credits', 'membership', 'plan_trial'));
