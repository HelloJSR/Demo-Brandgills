-- Country pricing (Admin → Credits & Commission → Country Pricing).
-- One row per plan or credit pack per country: its own price in that country's
-- charge currency, and whether it is on sale there. A country with no row uses
-- the base (UAE) price, converted. Prices are read on the server with the
-- service role, so only admins need access through RLS.

create table if not exists public.country_prices (
  id uuid primary key default gen_random_uuid(),
  item_type text not null check (item_type in ('membership', 'credits')),
  -- membership_plans.id (uuid) or credit_packages.id (text).
  item_id text not null,
  country text not null,
  -- In `currency`. Null: no price of its own (the row only hides the item).
  amount numeric(12, 2) check (amount is null or amount >= 0),
  currency text not null,
  hidden boolean not null default false,
  updated_by uuid references public.profiles (id) on delete set null,
  updated_at timestamptz not null default now(),
  unique (item_type, item_id, country)
);

alter table public.country_prices enable row level security;

drop policy if exists "country_prices: admins manage" on public.country_prices;
create policy "country_prices: admins manage" on public.country_prices
  for all
  using (public.is_admin())
  with check (public.is_admin());
