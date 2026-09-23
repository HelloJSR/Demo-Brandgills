-- BrandGills — multi-level Sales Team commissions.
--
-- Every sales member can have a sponsor (the member whose referral code
-- they joined under). profiles.referred_by already records "who referred
-- this account" (0032) — for sales accounts it now means their sponsor,
-- set by an admin when adding the member.
--
-- When a member makes a sale, besides their own (direct, level 0)
-- commission, each sponsor up the chain earns an override on that sale:
-- level 1 = the seller's sponsor, level 2 = the sponsor's sponsor, … The
-- number of levels and each level's % are admin settings
-- (platform_settings.sales.override_pcts). Override rows point back at the
-- sale that generated them. Run after 0032_admin_portal.sql.

alter table public.referral_sales
  add column if not exists level smallint not null default 0 check (level >= 0),
  add column if not exists source_sale_id uuid references public.referral_sales (id) on delete cascade,
  add column if not exists earned_from_id uuid references public.profiles (id) on delete set null;

create index if not exists referral_sales_source_idx on public.referral_sales (source_sale_id);
