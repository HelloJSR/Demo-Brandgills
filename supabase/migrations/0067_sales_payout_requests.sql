-- Sales team payout requests (migration 0067). A sales member asks to be paid what has been
-- approved; the admin pays it (bank / UPI) and marks it paid with the bank
-- reference. Commissions in a request are linked to it (payout_request_id), so
-- they can't be requested twice; rejecting a request frees them again.
create table if not exists public.sales_payout_requests (
  id uuid primary key default gen_random_uuid(),
  sales_id uuid not null references public.profiles (id) on delete cascade,
  amount numeric(12, 2) not null check (amount > 0),
  platform_fee numeric(12, 2) not null default 0,
  net_amount numeric(12, 2) not null,
  payout_method text,
  payout_details jsonb not null default '{}'::jsonb,
  status text not null default 'pending' check (status in ('pending', 'paid', 'rejected')),
  admin_note text,
  requested_at timestamptz not null default now(),
  processed_at timestamptz
);
create index if not exists sales_payout_requests_sales_idx on public.sales_payout_requests (sales_id, requested_at desc);
create index if not exists sales_payout_requests_status_idx on public.sales_payout_requests (status);

alter table public.sales_payout_requests enable row level security;

drop policy if exists "sales_payout_requests: owner reads own" on public.sales_payout_requests;
create policy "sales_payout_requests: owner reads own" on public.sales_payout_requests
  for select
  using (auth.uid() = sales_id or public.is_admin());

drop policy if exists "sales_payout_requests: admins write" on public.sales_payout_requests;
create policy "sales_payout_requests: admins write" on public.sales_payout_requests
  for all
  using (public.is_admin())
  with check (public.is_admin());

alter table public.referral_sales
  add column if not exists payout_request_id uuid references public.sales_payout_requests (id) on delete set null;
create index if not exists referral_sales_payout_request_idx on public.referral_sales (payout_request_id) where payout_request_id is not null;
