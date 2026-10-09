-- Sales agents added by their sponsor (Sales Portal → My Team → "Add sales
-- agent"). A sales member can add an agent under themselves or anyone in
-- their own downline. The account itself is a normal Sales Team profile
-- (account_type 'sales', referred_by = the chosen sponsor, commission =
-- the admin's standard rate); this table keeps the agent's personal,
-- address, work and emergency details, who added them and when they first
-- signed in (they must set their own password on that first sign-in).
--
-- Personal data: only the agent and admins read it through RLS. The
-- sponsor's upline sees it through the server (service role), scoped to
-- their own downline. All writes go through the server.

create table if not exists public.sales_agent_details (
  profile_id uuid primary key references public.profiles (id) on delete cascade,
  added_by uuid references public.profiles (id) on delete set null,
  email text,
  photo_url text,
  date_of_birth date,
  gender text,
  address_line1 text,
  address_line2 text,
  city text,
  state text,
  country text,
  postal_code text,
  territory text,
  engagement text check (engagement in ('full_time', 'part_time', 'freelance')),
  joining_date date,
  experience text,
  languages text[] not null default '{}',
  emergency_name text,
  emergency_relation text,
  emergency_phone text,
  notes text,
  -- Set when the agent signs in for the first time and sets their password.
  activated_at timestamptz,
  login_sent_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists sales_agent_details_added_by_idx on public.sales_agent_details (added_by);

alter table public.sales_agent_details enable row level security;

drop policy if exists "sales_agent_details: owner reads own" on public.sales_agent_details;
create policy "sales_agent_details: owner reads own" on public.sales_agent_details
  for select
  using (auth.uid() = profile_id or public.is_admin());

drop policy if exists "sales_agent_details: admins write" on public.sales_agent_details;
create policy "sales_agent_details: admins write" on public.sales_agent_details
  for all
  using (public.is_admin())
  with check (public.is_admin());

-- Agent profile photos (uploaded by the server only; publicly readable like
-- the other profile media buckets).
insert into storage.buckets (id, name, public)
values ('sales-media', 'sales-media', true)
on conflict (id) do nothing;

drop policy if exists "sales-media: public read" on storage.objects;
create policy "sales-media: public read" on storage.objects
  for select
  using (bucket_id = 'sales-media');
