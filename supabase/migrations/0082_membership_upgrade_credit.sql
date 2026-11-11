-- Membership upgrades are pro rata: the unused part of the current plan comes off the
-- new plan's price. price_inr stays the money actually paid on this purchase (so revenue
-- reports stay right); this column keeps the credit it counted, so a later upgrade can
-- work out the full value of this purchase.

alter table public.membership_subscriptions
  add column if not exists upgrade_credit_inr numeric(12, 2) not null default 0;
