-- Users could add credits to themselves: the insert policies on credit_transactions
-- let an account (or its workspace admin) insert any row for itself, and the
-- credit_transactions_apply trigger adds a 'credit' row straight to profiles.credits.
-- From now on a user (or workspace admin) may only insert debits (spending credits).
-- Credits are added only by the server (service role: purchases, refunds, rewards),
-- security-definer functions, or BrandGills admins.

drop policy if exists "credit_transactions: owner inserts own" on public.credit_transactions;
create policy "credit_transactions: owner inserts own" on public.credit_transactions
  for insert
  with check ((auth.uid() = profile_id and direction = 'debit') or public.is_admin());

do $$
begin
  if to_regprocedure('public.acts_for(uuid,text)') is not null then
    drop policy if exists "credit_transactions: workspace workspace admins insert" on public.credit_transactions;
    create policy "credit_transactions: workspace workspace admins insert" on public.credit_transactions
      for insert
      with check (public.acts_for(profile_id, 'admin') and direction = 'debit');
  end if;
end $$;
