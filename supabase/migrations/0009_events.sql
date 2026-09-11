-- BrandGills — Events & Networking: admin-curated events (summits, VIP
-- meetups, masterclasses) that creators browse and register for. Creators
-- have read + self-registration only; authoring stays admin-only (there's
-- no admin CMS UI yet, so events are seeded directly for now).

create table public.events (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text,
  category text not null default 'Networking' check (category in ('Networking', 'Masterclass', 'Summit', 'VIP Meetup')),
  cover_url text,
  location text,
  is_virtual boolean not null default false,
  host_name text,
  start_at timestamptz not null,
  end_at timestamptz,
  info_url text,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
create index events_start_idx on public.events (start_at);

create table public.event_registrations (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events (id) on delete cascade,
  creator_id uuid not null references public.profiles (id) on delete cascade,
  registered_at timestamptz not null default now(),
  unique (event_id, creator_id)
);

alter table public.events enable row level security;
alter table public.event_registrations enable row level security;

create policy "events: any authenticated user reads" on public.events
  for select
  using (true);
create policy "events: admin manages" on public.events
  for all
  using (public.is_admin())
  with check (public.is_admin());

create policy "event_registrations: creator manages own" on public.event_registrations
  for all
  using (auth.uid() = creator_id or public.is_admin())
  with check (auth.uid() = creator_id or public.is_admin());
