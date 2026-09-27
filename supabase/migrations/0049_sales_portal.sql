-- BrandGills — Sales portal (§4.22).
--
-- Sales accounts are still created only by an admin. A member who wants to
-- grow their team submits a request here; an admin approves it, which
-- invites the new member with the requester as their sponsor (so the
-- multi-level team tree stays admin-controlled).
-- Run after 0048_admin_roles.sql.

create table if not exists public.sales_member_requests (
  id uuid primary key default gen_random_uuid(),
  sponsor_id uuid not null references public.profiles (id) on delete cascade,
  full_name text not null,
  email text not null,
  mobile text,
  note text,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  created_at timestamptz not null default now(),
  handled_at timestamptz,
  handled_by uuid references public.profiles (id) on delete set null,
  new_member_id uuid references public.profiles (id) on delete set null
);
create index if not exists sales_member_requests_sponsor_idx on public.sales_member_requests (sponsor_id, created_at desc);
create index if not exists sales_member_requests_status_idx on public.sales_member_requests (status);

alter table public.sales_member_requests enable row level security;

create policy "sales_member_requests: sponsor reads own"
  on public.sales_member_requests for select
  using (auth.uid() = sponsor_id or public.is_admin());

create policy "sales_member_requests: sponsor submits"
  on public.sales_member_requests for insert
  with check (
    auth.uid() = sponsor_id
    and status = 'pending'
    and exists (select 1 from public.profiles p where p.id = auth.uid() and p.account_type = 'sales' and p.status = 'active')
  );

create policy "sales_member_requests: admins manage"
  on public.sales_member_requests for update
  using (public.is_admin())
  with check (public.is_admin());
