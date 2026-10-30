-- Sales Team → My Leads: the people and businesses a sales member is talking
-- to before they sign up. A lead holds the client's business and contact
-- details, what they need and where the conversation stands (on process /
-- paid / not interested). Every status change is kept with the comment the
-- member wrote (what the client said), so the history reads like a log.
--
-- A lead that matches an account the member referred (same mobile number,
-- e-mail or business name) follows that account: once it has bought, the lead
-- turns Paid on its own and My Clients shows the lead's status.
--
-- Personal data: a member reads and writes only their own leads; admins can
-- read them. All of it goes through RLS, nothing is shared with the team.

create table if not exists public.sales_leads (
  id uuid primary key default gen_random_uuid(),
  sales_id uuid not null references public.profiles (id) on delete cascade,
  business_name text not null,
  contact_name text not null,
  phone text not null,
  email text,
  address text,
  country text,
  state text,
  city text,
  social_url text,
  website text,
  requirements text,
  status text not null default 'on_process' check (status in ('on_process', 'paid', 'not_interested')),
  -- The latest comment on the status (what the client said).
  status_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists sales_leads_sales_idx on public.sales_leads (sales_id, created_at desc);

create table if not exists public.sales_lead_updates (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null references public.sales_leads (id) on delete cascade,
  sales_id uuid not null references public.profiles (id) on delete cascade,
  status text not null check (status in ('on_process', 'paid', 'not_interested')),
  note text,
  -- True when the system changed the status (the client bought).
  auto boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists sales_lead_updates_lead_idx on public.sales_lead_updates (lead_id, created_at desc);

alter table public.sales_leads enable row level security;
alter table public.sales_lead_updates enable row level security;

drop policy if exists "sales_leads: owner reads" on public.sales_leads;
create policy "sales_leads: owner reads" on public.sales_leads
  for select using (auth.uid() = sales_id or public.is_admin());

drop policy if exists "sales_leads: owner writes" on public.sales_leads;
create policy "sales_leads: owner writes" on public.sales_leads
  for all using (auth.uid() = sales_id) with check (auth.uid() = sales_id);

drop policy if exists "sales_lead_updates: owner reads" on public.sales_lead_updates;
create policy "sales_lead_updates: owner reads" on public.sales_lead_updates
  for select using (auth.uid() = sales_id or public.is_admin());

drop policy if exists "sales_lead_updates: owner writes" on public.sales_lead_updates;
create policy "sales_lead_updates: owner writes" on public.sales_lead_updates
  for all using (auth.uid() = sales_id) with check (auth.uid() = sales_id);

-- Profile ids whose sign-in e-mail is one of `p_emails` (e-mails live in
-- auth.users, which the API doesn't expose). Used to match a lead's e-mail with
-- an account the member referred. Server (service role) only.
create or replace function public.find_profiles_by_email(p_emails text[])
returns table (profile_id uuid, email text)
language sql
security definer
set search_path = public, auth
as $$
  select u.id, lower(u.email)::text
  from auth.users u
  where lower(u.email) = any (select lower(e) from unnest(p_emails) as e);
$$;

revoke all on function public.find_profiles_by_email(text[]) from public, anon, authenticated;
grant execute on function public.find_profiles_by_email(text[]) to service_role;

-- Where the business is: the country, its own kind of region (emirate, state,
-- province…) and the city. Safe to run again.
alter table public.sales_leads add column if not exists country text;
alter table public.sales_leads add column if not exists state text;
alter table public.sales_leads add column if not exists city text;
