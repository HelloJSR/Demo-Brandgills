-- 0096: a yearly price on a membership plan.
-- Admin → Membership Plans → a plan → "Yearly price". The plans page then has a
-- Monthly / Yearly switch: Yearly shows this price, and buying it gives the plan
-- for 365 days. Empty = the plan is sold for its own validity only.
-- Run in the Supabase SQL editor (any time after 0032).

alter table public.membership_plans add column if not exists price_yearly_inr numeric(12, 2) check (price_yearly_inr is null or price_yearly_inr >= 0);
