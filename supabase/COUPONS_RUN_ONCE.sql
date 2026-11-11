-- BrandGills: Membership coupons. Paste this whole file into the Supabase SQL Editor and press Run.
-- It is migration 0069. Safe to run more than once. Delete this file afterwards.

-- BrandGills — Membership coupons.
--
-- The admin creates coupons (Admin → Membership Coupons): how much discount,
-- and who it is for (creators, brands, agencies) and on which plans. A member
-- types the code when buying a membership and gets the discount.
--
--   membership_coupons             one row per code
--   membership_coupon_redemptions  every time a code was used (limits are counted from here)
--
-- Users never read these tables directly: the server checks a code with the
-- service role and shows only the result. Run after 0068_email_suite.sql.
-- Safe to run more than once.

create table if not exists public.membership_coupons (
  id uuid primary key default gen_random_uuid(),
  -- Upper-case letters and digits, as the member types it.
  code text not null unique check (code ~ '^[A-Z0-9]{3,24}$'),
  description text,
  discount_type text not null check (discount_type in ('percent', 'flat')),
  -- percent: 1-100. flat: an amount in INR (the admin enters it in the admin currency).
  discount_value numeric(12, 2) not null check (discount_value > 0),
  -- Upper limit of a percent coupon, in INR. Null = no cap.
  max_discount_inr numeric(12, 2) check (max_discount_inr is null or max_discount_inr > 0),
  -- Which kinds of account can use it.
  audiences text[] not null default '{creator,brand,agency}' check (audiences <@ array['creator', 'brand', 'agency'] and cardinality(audiences) > 0),
  -- Empty = every plan; otherwise only these membership_plans.
  plan_ids uuid[] not null default '{}',
  -- Null = unlimited uses overall.
  max_redemptions integer check (max_redemptions is null or max_redemptions > 0),
  per_user_limit integer not null default 1 check (per_user_limit > 0),
  starts_at timestamptz,
  expires_at timestamptz,
  active boolean not null default true,
  redeemed_count integer not null default 0,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.membership_coupon_redemptions (
  id uuid primary key default gen_random_uuid(),
  coupon_id uuid not null references public.membership_coupons (id) on delete cascade,
  profile_id uuid not null references public.profiles (id) on delete cascade,
  plan_id uuid,
  plan_name text,
  original_inr numeric(12, 2) not null,
  discount_inr numeric(12, 2) not null,
  paid_inr numeric(12, 2) not null,
  payment_id text,
  created_at timestamptz not null default now()
);
create index if not exists membership_coupon_redemptions_coupon_idx on public.membership_coupon_redemptions (coupon_id, created_at desc);
create index if not exists membership_coupon_redemptions_user_idx on public.membership_coupon_redemptions (profile_id, coupon_id);

-- The coupon a payment was started with, so it is counted once the payment is confirmed.
alter table public.razorpay_payments add column if not exists coupon_code text;

alter table public.membership_coupons enable row level security;
alter table public.membership_coupon_redemptions enable row level security;
drop policy if exists "membership_coupons: admin all" on public.membership_coupons;
create policy "membership_coupons: admin all" on public.membership_coupons for all using (public.is_admin()) with check (public.is_admin());
drop policy if exists "membership_coupon_redemptions: admin reads" on public.membership_coupon_redemptions;
create policy "membership_coupon_redemptions: admin reads" on public.membership_coupon_redemptions for select using (public.is_admin());
