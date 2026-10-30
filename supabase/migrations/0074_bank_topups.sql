-- Brand wallet top-ups by bank transfer. The brand sends money to BrandGills'
-- bank account (Admin → Settings → Billing & invoices), then tells us here how
-- much and the transfer reference. An admin checks the bank statement and
-- approves it — only then is the wallet credited (one escrow_deposit row) — or
-- rejects it with a reason.
--
-- The brand reads its own requests; admins read all. Every write goes through
-- the server (service role) after its checks. Safe to run more than once.

create table if not exists public.bank_topups (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles (id) on delete cascade,
  -- What the brand says it sent, in its own currency, and the same in INR (what gets credited).
  amount_local numeric(14, 2) not null check (amount_local > 0),
  currency text not null,
  amount_inr numeric(12, 2) not null check (amount_inr > 0),
  -- The bank's transfer reference (UTR / transaction id) the brand copied.
  reference text not null,
  note text,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  admin_note text,
  processed_by uuid references public.profiles (id) on delete set null,
  processed_at timestamptz,
  wallet_transaction_id uuid references public.wallet_transactions (id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists bank_topups_status_idx on public.bank_topups (status, created_at desc);
create index if not exists bank_topups_profile_idx on public.bank_topups (profile_id, created_at desc);

alter table public.bank_topups enable row level security;

drop policy if exists "bank_topups: owner or admin reads" on public.bank_topups;
create policy "bank_topups: owner or admin reads" on public.bank_topups
  for select using (auth.uid() = profile_id or public.is_admin());
