-- Membership plans: "Available to" is now Creator, Brand, Agency or Everyone.
-- Before this, brands and agencies shared one option ("brand").
--
-- Existing "brand" plans keep meaning brands only from now on, so agencies
-- see them no longer: create Agency plans in Admin → Membership Plans (or
-- switch an existing plan to Agency / Everyone).
--
-- Run after 0070_sales_payout_requests.sql. Safe to run more than once.

alter table public.membership_plans drop constraint if exists membership_plans_audience_check;
alter table public.membership_plans
  add constraint membership_plans_audience_check check (audience in ('creator', 'brand', 'agency', 'all'));
