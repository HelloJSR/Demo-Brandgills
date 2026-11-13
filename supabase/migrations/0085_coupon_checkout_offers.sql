-- Admin → Membership Coupons → "Show at checkout": coupons with this switch on
-- are listed as offers in the membership "Review your order" popup, for the
-- accounts and plans they work for. Coupons without it stay private codes that
-- work only when typed. Safe to run more than once.
alter table public.membership_coupons
  add column if not exists show_at_checkout boolean not null default false;
