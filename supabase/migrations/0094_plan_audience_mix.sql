-- 0094: a membership plan can be for more than one kind of account.
-- Admin → Membership Plans → "Available to" now has tick boxes. A mix is
-- stored as the kinds joined by commas (creator, brand, agency, in that
-- order); all three together stay "all".
-- Run in the Supabase SQL editor (any time after 0071).

alter table public.membership_plans drop constraint if exists membership_plans_audience_check;
alter table public.membership_plans
  add constraint membership_plans_audience_check
  check (audience in ('creator', 'brand', 'agency', 'all', 'creator,brand', 'creator,agency', 'brand,agency'));
