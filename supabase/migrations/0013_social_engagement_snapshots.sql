-- Historical engagement tracking, started from today — social_accounts only
-- ever held a current snapshot, so there was no real month-by-month trend
-- data to chart. Every sync (manual entry, YouTube fetch, Meta OAuth
-- connect/refresh) now also appends a row here, so the Social Performance
-- chart grows real history over time instead of showing fabricated months.
create table public.social_engagement_snapshots (
  id uuid primary key default gen_random_uuid(),
  creator_id uuid not null references public.profiles (id) on delete cascade,
  platform text not null,
  followers integer not null default 0,
  engagement numeric(6, 2) not null default 0,
  captured_at timestamptz not null default now()
);
create index social_engagement_snapshots_creator_idx on public.social_engagement_snapshots (creator_id, captured_at);

alter table public.social_engagement_snapshots enable row level security;

create policy "social_engagement_snapshots: owner manages own" on public.social_engagement_snapshots
  for all
  using (auth.uid() = creator_id or public.is_admin())
  with check (auth.uid() = creator_id or public.is_admin());
