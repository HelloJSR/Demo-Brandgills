-- BrandGills: migrations 0085, 0086, 0089 and 0090 in one go.
-- Paste all of this into Supabase → SQL Editor → New query, then press Run.
-- Everything runs inside one transaction: if any step fails, nothing changes.
-- Safe to run more than once.

begin;

-- =====================================================================
-- 0085_coupon_checkout_offers.sql
-- =====================================================================

-- Admin → Membership Coupons → "Show at checkout": coupons with this switch on
-- are listed as offers in the membership "Review your order" popup, for the
-- accounts and plans they work for. Coupons without it stay private codes that
-- work only when typed. Safe to run more than once.
alter table public.membership_coupons
  add column if not exists show_at_checkout boolean not null default false;


-- =====================================================================
-- 0086_sales_lead_interested.sql
-- =====================================================================

-- Sales Team → My Leads: a new first status, "Interested", before "On process".
-- Safe to run more than once.
alter table public.sales_leads drop constraint if exists sales_leads_status_check;
alter table public.sales_leads
  add constraint sales_leads_status_check check (status in ('interested', 'on_process', 'paid', 'not_interested'));

alter table public.sales_lead_updates drop constraint if exists sales_lead_updates_status_check;
alter table public.sales_lead_updates
  add constraint sales_lead_updates_status_check check (status in ('interested', 'on_process', 'paid', 'not_interested'));


-- =====================================================================
-- 0089_creator_nationality.sql
-- =====================================================================

-- BrandGills — creator nationality.
--
-- Creators can add their nationality on their profile (it can differ from the
-- country they live in), and brands can filter Find Creators by it.
-- ISO country code, like profiles.country.
--
-- Independent of 0087 / 0088; safe to run on its own.

alter table public.creator_profiles
  add column if not exists nationality text check (nationality is null or nationality ~ '^[A-Z]{2}$');

create index if not exists creator_profiles_nationality on public.creator_profiles (nationality) where nationality is not null;


-- =====================================================================
-- 0090_creator_referrals.sql
-- =====================================================================

-- BrandGills — Creator Refer & Earn tracking.
--
-- Each creator shares app.brandgills.ai/r/<their code>. Opening it is a click
-- (creator_referral_clicks) and remembers the code on that device; a creator
-- account made from it is a referral (creator_referrals). The reward
-- (Admin → Platform Settings → Refer & Earn) is given when the friend joins
-- or on the friend's first paid membership. Credits are added straight away;
-- money and free membership days wait for the admin to mark them given.
--
-- A creator's code lives in profiles.referral_code (made the first time they
-- open Refer & Earn). Sales codes use the same column; creators and sales
-- members are told apart by account_type.
--
-- Independent of 0087–0089.

create table if not exists public.creator_referral_clicks (
  id uuid primary key default gen_random_uuid(),
  referrer_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now()
);
create index if not exists creator_referral_clicks_referrer on public.creator_referral_clicks (referrer_id, created_at desc);
create index if not exists creator_referral_clicks_time on public.creator_referral_clicks (created_at desc);

create table if not exists public.creator_referrals (
  id uuid primary key default gen_random_uuid(),
  referrer_id uuid not null references public.profiles (id) on delete cascade,
  -- One referrer per new account.
  referred_id uuid not null unique references public.profiles (id) on delete cascade,
  -- joined: waiting for the friend's first paid plan · pending: reward due, admin gives it · rewarded: done · capped: over the creator's limit
  status text not null default 'joined' check (status in ('joined', 'pending', 'rewarded', 'capped')),
  reward_type text check (reward_type in ('credits', 'cash', 'days')),
  reward_value numeric(12, 2),
  created_at timestamptz not null default now(),
  rewarded_at timestamptz
);
create index if not exists creator_referrals_referrer on public.creator_referrals (referrer_id, created_at desc);
create index if not exists creator_referrals_time on public.creator_referrals (created_at desc);

alter table public.creator_referral_clicks enable row level security;
alter table public.creator_referrals enable row level security;

drop policy if exists "creator_referral_clicks: own or admin" on public.creator_referral_clicks;
create policy "creator_referral_clicks: own or admin" on public.creator_referral_clicks
  for select using (auth.uid() = referrer_id or public.is_admin());

drop policy if exists "creator_referrals: own or admin reads" on public.creator_referrals;
create policy "creator_referrals: own or admin reads" on public.creator_referrals
  for select using (auth.uid() = referrer_id or public.is_admin());

drop policy if exists "creator_referrals: admin writes" on public.creator_referrals;
create policy "creator_referrals: admin writes" on public.creator_referrals
  for all using (public.is_admin()) with check (public.is_admin());


commit;

-- ---------------------------------------------------------------------
-- Check: every row below should say true.
-- ---------------------------------------------------------------------
select 'show_at_checkout column (0085)' as step, exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'membership_coupons' and column_name = 'show_at_checkout') as done
union all
select 'Interested lead status (0086)', exists (select 1 from pg_constraint where conname = 'sales_leads_status_check' and pg_get_constraintdef(oid) like '%interested%')
union all
select 'creator nationality column (0089)', exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'creator_profiles' and column_name = 'nationality')
union all
select 'creator referral tables (0090)', to_regclass('public.creator_referrals') is not null and to_regclass('public.creator_referral_clicks') is not null;
