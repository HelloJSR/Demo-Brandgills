-- BrandGills — international bank payouts (IBAN + SWIFT/BIC).
--
-- Creators outside India (UAE, UK, EU…) get paid to an IBAN. Adds the
-- method and its fields next to the existing UPI / Indian bank ones.
-- Run after 0040_notification_prefs.sql.

alter table public.profiles drop constraint if exists profiles_payout_method_check;
alter table public.profiles
  add constraint profiles_payout_method_check check (payout_method in ('upi', 'bank', 'iban'));

alter table public.profiles
  add column if not exists payout_iban text,
  add column if not exists payout_swift text,
  add column if not exists payout_bank_name text;
