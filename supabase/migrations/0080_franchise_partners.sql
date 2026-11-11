-- BrandGills — State and Country Franchise Partners.
--
-- An admin can make a sales member a State Franchise Partner (one state of
-- one country) or a Country Franchise Partner (one whole country). On top of
-- their own commission (unchanged), a partner earns their franchise % on
-- every sale made by any other sales member based in that area — the
-- seller's profiles.country and profiles.metadata->>'state'.
--
-- Those earnings are referral_sales rows with franchise_kind set ('state' or
-- 'country'), level 1, the sale that earned them in source_sale_id and the
-- seller in earned_from_id. So they go through the same approve → pay flow,
-- payout requests, and are voided when the source sale is rejected.
--
-- One partner per area, and one franchise role per person.
-- Run after 0079_tutorials.sql.

create table if not exists public.franchise_partners (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null unique references public.profiles (id) on delete cascade,
  kind text not null check (kind in ('state', 'country')),
  -- ISO country code, as in profiles.country.
  country text not null,
  -- The state name for a State Franchise Partner (as stored in profiles.metadata->>'state'); null for a country.
  state text,
  commission_pct numeric(5, 2) not null check (commission_pct > 0 and commission_pct <= 100),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint franchise_partners_area check ((kind = 'state') = (coalesce(state, '') <> ''))
);
create unique index if not exists franchise_partners_area_idx on public.franchise_partners (kind, country, coalesce(state, ''));

alter table public.franchise_partners enable row level security;
drop policy if exists "franchise_partners: owner reads own" on public.franchise_partners;
create policy "franchise_partners: owner reads own" on public.franchise_partners
  for select
  using (auth.uid() = profile_id or public.is_admin());
drop policy if exists "franchise_partners: admins write" on public.franchise_partners;
create policy "franchise_partners: admins write" on public.franchise_partners
  for all
  using (public.is_admin())
  with check (public.is_admin());

-- Same admin-team rule as the other sales tables (0050): only finance (and super admins) write.
drop policy if exists "franchise_partners: admin role insert" on public.franchise_partners;
drop policy if exists "franchise_partners: admin role update" on public.franchise_partners;
drop policy if exists "franchise_partners: admin role delete" on public.franchise_partners;
create policy "franchise_partners: admin role insert" on public.franchise_partners as restrictive
  for insert with check (not public.is_admin() or public.admin_has(array['finance']));
create policy "franchise_partners: admin role update" on public.franchise_partners as restrictive
  for update using (not public.is_admin() or public.admin_has(array['finance'])) with check (not public.is_admin() or public.admin_has(array['finance']));
create policy "franchise_partners: admin role delete" on public.franchise_partners as restrictive
  for delete using (not public.is_admin() or public.admin_has(array['finance']));

-- Which franchise role earned a commission row (null for own and team commission).
alter table public.referral_sales add column if not exists franchise_kind text check (franchise_kind in ('state', 'country'));
create index if not exists referral_sales_franchise_idx on public.referral_sales (sales_id, created_at desc) where franchise_kind is not null;
