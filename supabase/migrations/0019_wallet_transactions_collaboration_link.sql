-- BrandGills — Brand Panel: Payments module needs to show payment status and
-- transaction history PER COLLABORATION, not just a flat wallet ledger.
-- wallet_transactions had no link back to the collaboration it was for
-- (only a free-text description) — add a nullable FK so escrow-fund/release
-- transactions going forward can be joined directly to their collaboration.
-- Existing rows simply have collaboration_id = null and still show up fine
-- in the plain Wallet ledger, which never relied on this column.

alter table public.wallet_transactions
  add column collaboration_id uuid references public.collaborations (id) on delete set null;

create index wallet_transactions_collaboration_idx on public.wallet_transactions (collaboration_id);
