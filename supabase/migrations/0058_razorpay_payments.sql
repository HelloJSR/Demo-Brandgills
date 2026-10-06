-- BrandGills — Razorpay payments (wallet top-ups, credit packs, memberships).
--
-- One row per Razorpay order. The server creates the order (status
-- 'created'), and marks it 'paid' only after it has verified the checkout
-- signature and asked Razorpay for the payment. The status flip happens in a
-- single conditional update, so a payment can never be credited twice (a page
-- refresh, a double click or a retry all end up as no-ops).
--
-- Only the server (service role) reads and writes it: RLS is on with no
-- policies. Safe to run more than once.

create table if not exists public.razorpay_payments (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles (id) on delete cascade,
  purpose text not null check (purpose in ('wallet_topup', 'credits', 'membership')),
  reference text,                         -- credit package id / membership plan id
  amount_inr numeric(12, 2) not null,
  amount_paise bigint not null,
  order_id text not null unique,
  payment_id text unique,
  status text not null default 'created' check (status in ('created', 'paid', 'failed')),
  created_at timestamptz not null default now(),
  paid_at timestamptz
);
create index if not exists razorpay_payments_profile_idx on public.razorpay_payments (profile_id, created_at desc);

alter table public.razorpay_payments enable row level security;
