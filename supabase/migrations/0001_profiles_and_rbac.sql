-- BrandGills — Phase 1: profiles, account types, statuses, RBAC.
-- Run against your Supabase project (SQL Editor, or `supabase db push` if you use the CLI).

create type account_type as enum ('creator', 'brand', 'agency', 'sales', 'admin');

create type account_status as enum (
  'pending_verification',
  'pending_approval',
  'active',
  'suspended',
  'rejected',
  'deactivated'
);

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  account_type account_type not null,
  status account_status not null default 'pending_verification',
  full_name text,
  business_name text,
  username text unique,
  mobile text,
  category text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index profiles_account_type_idx on public.profiles (account_type);
create index profiles_status_idx on public.profiles (status);

create table public.admin_audit_log (
  id uuid primary key default gen_random_uuid(),
  admin_id uuid not null references public.profiles (id),
  action text not null,
  target_user_id uuid references public.profiles (id),
  notes text,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- updated_at maintenance
-- ---------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger profiles_set_updated_at
  before update on public.profiles
  for each row
  execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Auto-create a profile row when a new auth user signs up.
-- account_type / full_name / business_name / username / mobile / category are
-- passed in via supabase.auth.signUp({ options: { data: {...} } }) on the client.
-- ---------------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  insert into public.profiles (id, account_type, full_name, business_name, username, mobile, category)
  values (
    new.id,
    coalesce((new.raw_user_meta_data ->> 'account_type')::account_type, 'creator'),
    new.raw_user_meta_data ->> 'full_name',
    new.raw_user_meta_data ->> 'business_name',
    new.raw_user_meta_data ->> 'username',
    new.raw_user_meta_data ->> 'mobile',
    new.raw_user_meta_data ->> 'category'
  );
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row
  execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- Once the user confirms their email, move them out of pending_verification:
-- brand/agency go to pending_approval (admin sign-off required), everyone
-- else goes straight to active. Matches the prototype's registration flow.
-- ---------------------------------------------------------------------------
create or replace function public.handle_email_confirmed()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  if old.email_confirmed_at is null and new.email_confirmed_at is not null then
    update public.profiles
    set status = case
      when account_type in ('brand', 'agency') then 'pending_approval'::account_status
      else 'active'::account_status
    end
    where id = new.id and status = 'pending_verification';
  end if;
  return new;
end;
$$;

create trigger on_auth_user_email_confirmed
  after update of email_confirmed_at on auth.users
  for each row
  execute function public.handle_email_confirmed();

-- ---------------------------------------------------------------------------
-- Row-Level Security
-- ---------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.admin_audit_log enable row level security;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and account_type = 'admin' and status = 'active'
  );
$$;

create policy "profiles: read own" on public.profiles
  for select
  using (auth.uid() = id);

create policy "profiles: admins read all" on public.profiles
  for select
  using (public.is_admin());

create policy "profiles: update own (non-privileged fields only)" on public.profiles
  for update
  using (auth.uid() = id)
  with check (
    auth.uid() = id
    and account_type = (select account_type from public.profiles where id = auth.uid())
    and status = (select status from public.profiles where id = auth.uid())
  );

create policy "profiles: admins update all" on public.profiles
  for update
  using (public.is_admin());

create policy "admin_audit_log: admins only" on public.admin_audit_log
  for all
  using (public.is_admin())
  with check (public.is_admin());
