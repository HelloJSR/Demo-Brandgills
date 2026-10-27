-- Credit packages: who can buy each one (Creator, Brand, Agency or Everyone),
-- like membership plans. A package shows only on that portal's Wallet → Buy
-- Credits. Existing packages stay available to everyone.
--
-- Run after 0071_membership_plan_agency.sql. Safe to run more than once.

alter table public.credit_packages add column if not exists audience text not null default 'all';
alter table public.credit_packages drop constraint if exists credit_packages_audience_check;
alter table public.credit_packages
  add constraint credit_packages_audience_check check (audience in ('creator', 'brand', 'agency', 'all'));
