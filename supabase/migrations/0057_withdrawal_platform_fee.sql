-- BrandGills — platform fee on withdrawals.
--
-- A withdrawal request now records the platform fee that applies to it (taken
-- from the amount when an admin approves the request) and what the creator
-- will actually receive. wallet_transaction_id points at the ledger row that
-- reserved the amount, so the approval can stamp the fee onto it.
--
-- Safe to run more than once. Requests made before this migration keep
-- null fee / net amount and are treated as "no fee".

alter table public.withdrawal_requests
  add column if not exists platform_fee numeric(12, 2) not null default 0,
  add column if not exists net_amount numeric(12, 2),
  add column if not exists wallet_transaction_id uuid references public.wallet_transactions (id) on delete set null;
