-- BrandGills — real Collaboration & Escrow workflow support:
-- localized currency display, and a credits ledger for the "unlock to
-- invite" mechanic (mirrors wallet_transactions but for the credits pool).

alter table public.profiles add column country text;

-- Real escrow needs a distinct "brand has funded, creator can start" state
-- between agreeing and actually doing the work — the original stage order
-- only had a single terminal "payment" step, which better fits "payout
-- released after approval" than "funds held up front." Also add explicit
-- terminal states for a declined/cancelled collaboration instead of just
-- deleting the row.
alter type collab_stage add value if not exists 'escrow_funded' after 'scheduling';
alter type collab_stage add value if not exists 'declined';
alter type collab_stage add value if not exists 'cancelled';

create table public.credit_transactions (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles (id) on delete cascade,
  type text not null,
  description text not null,
  amount integer not null check (amount > 0),
  direction text not null check (direction in ('credit', 'debit')),
  collaboration_id uuid references public.collaborations (id) on delete set null,
  created_at timestamptz not null default now()
);
create index credit_transactions_profile_idx on public.credit_transactions (profile_id, created_at desc);

create or replace function public.apply_credit_transaction()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  update public.profiles
  set credits = credits + (case when new.direction = 'credit' then new.amount else -new.amount end)
  where id = new.profile_id;
  return new;
end;
$$;

create trigger credit_transactions_apply
  after insert on public.credit_transactions
  for each row
  execute function public.apply_credit_transaction();

-- Tracks which brand<->creator pairs have already been "unlocked" so a
-- brand only spends credits the first time they start a collaboration with
-- a given creator, not on every subsequent one.
create table public.creator_unlocks (
  brand_id uuid not null references public.profiles (id) on delete cascade,
  creator_id uuid not null references public.profiles (id) on delete cascade,
  unlocked_at timestamptz not null default now(),
  primary key (brand_id, creator_id)
);

alter table public.credit_transactions enable row level security;
alter table public.creator_unlocks enable row level security;

create policy "credit_transactions: owner reads own" on public.credit_transactions
  for select
  using (auth.uid() = profile_id or public.is_admin());
create policy "credit_transactions: owner inserts own" on public.credit_transactions
  for insert
  with check (auth.uid() = profile_id or public.is_admin());

create policy "creator_unlocks: brand manages own" on public.creator_unlocks
  for all
  using (auth.uid() = brand_id or public.is_admin())
  with check (auth.uid() = brand_id or public.is_admin());
