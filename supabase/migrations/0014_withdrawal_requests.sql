-- Withdraw Money: no payout-gateway integration exists yet (no
-- Razorpay/Cashfree keys), so this is a real request-and-track flow rather
-- than a fake instant payout — the creator's balance is reserved
-- immediately, and an admin marks the request paid once they've sent the
-- money manually via their own banking/UPI app. Common early-stage pattern
-- before a payout API is wired in.

alter table public.profiles
  add column payout_method text check (payout_method in ('upi', 'bank')),
  add column payout_upi_id text,
  add column payout_bank_account text,
  add column payout_bank_ifsc text,
  add column payout_bank_holder_name text;

create table public.withdrawal_requests (
  id uuid primary key default gen_random_uuid(),
  creator_id uuid not null references public.profiles (id) on delete cascade,
  amount numeric(12, 2) not null,
  payout_method text not null,
  payout_details jsonb not null,
  status text not null default 'pending' check (status in ('pending', 'paid', 'rejected')),
  admin_note text,
  requested_at timestamptz not null default now(),
  processed_at timestamptz
);
create index withdrawal_requests_creator_idx on public.withdrawal_requests (creator_id, requested_at desc);
create index withdrawal_requests_status_idx on public.withdrawal_requests (status);

alter table public.withdrawal_requests enable row level security;

create policy "withdrawal_requests: creator inserts own" on public.withdrawal_requests
  for insert
  with check (auth.uid() = creator_id);

create policy "withdrawal_requests: creator + admin read" on public.withdrawal_requests
  for select
  using (auth.uid() = creator_id or public.is_admin());

create policy "withdrawal_requests: admin updates" on public.withdrawal_requests
  for update
  using (public.is_admin())
  with check (public.is_admin());
