-- BrandGills — Phase 2: creator profiles, campaigns, collaborations, chat,
-- agreements, wallet, notifications, calendar. Covers the shared marketplace
-- domain used by both the Creator Portal (Phase 2) and Brand Portal (Phase 3).

-- ---------------------------------------------------------------------------
-- Wallet (cached balance on profiles; wallet_transactions is the ledger)
-- ---------------------------------------------------------------------------
alter table public.profiles add column wallet_balance numeric(12, 2) not null default 0;
alter table public.profiles add column credits integer not null default 0;
alter table public.profiles add column membership_plan text;

create table public.wallet_transactions (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles (id) on delete cascade,
  type text not null,
  description text not null,
  amount numeric(12, 2) not null,
  direction text not null check (direction in ('credit', 'debit')),
  created_at timestamptz not null default now()
);
create index wallet_transactions_profile_idx on public.wallet_transactions (profile_id, created_at desc);

create or replace function public.apply_wallet_transaction()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  update public.profiles
  set wallet_balance = wallet_balance + (case when new.direction = 'credit' then new.amount else -new.amount end)
  where id = new.profile_id;
  return new;
end;
$$;

create trigger wallet_transactions_apply
  after insert on public.wallet_transactions
  for each row
  execute function public.apply_wallet_transaction();

-- ---------------------------------------------------------------------------
-- Creator profile extension (1:1 with profiles where account_type = 'creator')
-- ---------------------------------------------------------------------------
create table public.creator_profiles (
  profile_id uuid primary key references public.profiles (id) on delete cascade,
  bio text,
  about text,
  categories text[] not null default '{}',
  location text,
  languages text[] not null default '{}',
  availability text not null default 'Available' check (availability in ('Available', 'Busy', 'Not Available')),
  price_from numeric(12, 2),
  is_public boolean not null default true,
  verified boolean not null default false,
  updated_at timestamptz not null default now()
);

create trigger creator_profiles_set_updated_at
  before update on public.creator_profiles
  for each row
  execute function public.set_updated_at();

create table public.social_accounts (
  id uuid primary key default gen_random_uuid(),
  creator_id uuid not null references public.profiles (id) on delete cascade,
  platform text not null check (platform in ('Instagram', 'Facebook', 'YouTube', 'LinkedIn', 'TikTok', 'X', 'Pinterest', 'Snapchat', 'Website')),
  handle text,
  followers integer not null default 0,
  engagement numeric(5, 2) not null default 0,
  connected boolean not null default false,
  last_synced_at timestamptz,
  created_at timestamptz not null default now(),
  unique (creator_id, platform)
);

create table public.creator_services (
  id uuid primary key default gen_random_uuid(),
  creator_id uuid not null references public.profiles (id) on delete cascade,
  name text not null,
  price numeric(12, 2) not null,
  deliverables text,
  turnaround_days integer,
  created_at timestamptz not null default now()
);

create table public.portfolio_items (
  id uuid primary key default gen_random_uuid(),
  creator_id uuid not null references public.profiles (id) on delete cascade,
  brand_name text not null,
  campaign_name text,
  platform text,
  result_text text,
  media_url text,
  created_at timestamptz not null default now()
);

create table public.reviews (
  id uuid primary key default gen_random_uuid(),
  collaboration_id uuid,
  reviewer_id uuid not null references public.profiles (id),
  reviewee_id uuid not null references public.profiles (id),
  rating numeric(2, 1) not null check (rating between 1 and 5),
  comment text,
  created_at timestamptz not null default now()
);
create index reviews_reviewee_idx on public.reviews (reviewee_id);

-- ---------------------------------------------------------------------------
-- Campaigns
-- ---------------------------------------------------------------------------
create type campaign_status as enum (
  'draft', 'published', 'applications_open', 'creator_selection', 'negotiation',
  'agreement_pending', 'in_progress', 'content_review', 'completed', 'cancelled', 'archived'
);
create type campaign_type as enum (
  'paid', 'barter', 'product_review', 'brand_awareness', 'event_coverage',
  'product_launch', 'affiliate', 'giveaway', 'ugc', 'custom'
);
create type campaign_visibility as enum ('public', 'invite_only', 'private');

create table public.campaigns (
  id uuid primary key default gen_random_uuid(),
  brand_id uuid not null references public.profiles (id) on delete cascade,
  title text not null,
  objective text,
  description text,
  campaign_type campaign_type not null default 'paid',
  visibility campaign_visibility not null default 'public',
  status campaign_status not null default 'draft',
  budget numeric(12, 2),
  creator_budget numeric(12, 2),
  platforms text[] not null default '{}',
  deliverables text[] not null default '{}',
  eligibility jsonb not null default '{}'::jsonb,
  start_date date,
  end_date date,
  application_deadline date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index campaigns_brand_idx on public.campaigns (brand_id);
create index campaigns_status_idx on public.campaigns (status);

create trigger campaigns_set_updated_at
  before update on public.campaigns
  for each row
  execute function public.set_updated_at();

create type application_status as enum ('applied', 'under_review', 'selected', 'rejected', 'withdrawn');

create table public.campaign_applications (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.campaigns (id) on delete cascade,
  creator_id uuid not null references public.profiles (id) on delete cascade,
  status application_status not null default 'applied',
  quote numeric(12, 2),
  notes text,
  applied_at timestamptz not null default now(),
  unique (campaign_id, creator_id)
);
create index campaign_applications_creator_idx on public.campaign_applications (creator_id);

-- ---------------------------------------------------------------------------
-- Collaborations (post-selection lifecycle)
-- ---------------------------------------------------------------------------
create type collab_stage as enum (
  'invitation', 'application', 'negotiation', 'agreement', 'scheduling',
  'content_creation', 'content_submission', 'review', 'revision', 'approval',
  'payment', 'completion', 'rating'
);

create table public.collaborations (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid references public.campaigns (id) on delete set null,
  brand_id uuid not null references public.profiles (id) on delete cascade,
  creator_id uuid not null references public.profiles (id) on delete cascade,
  stage collab_stage not null default 'invitation',
  amount numeric(12, 2),
  deadline date,
  platform text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index collaborations_brand_idx on public.collaborations (brand_id);
create index collaborations_creator_idx on public.collaborations (creator_id);

create trigger collaborations_set_updated_at
  before update on public.collaborations
  for each row
  execute function public.set_updated_at();

create type deliverable_status as enum (
  'pending', 'submitted', 'under_review', 'revision_requested', 'approved', 'rejected'
);

create table public.deliverables (
  id uuid primary key default gen_random_uuid(),
  collaboration_id uuid not null references public.collaborations (id) on delete cascade,
  type text not null,
  due_date date,
  status deliverable_status not null default 'pending',
  submission_url text,
  feedback text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index deliverables_collab_idx on public.deliverables (collaboration_id);

create trigger deliverables_set_updated_at
  before update on public.deliverables
  for each row
  execute function public.set_updated_at();

create type agreement_status as enum (
  'draft', 'pending_review', 'pending_signature', 'signed', 'cancelled', 'expired'
);

create table public.agreements (
  id uuid primary key default gen_random_uuid(),
  collaboration_id uuid not null references public.collaborations (id) on delete cascade,
  amount numeric(12, 2) not null,
  status agreement_status not null default 'draft',
  deliverables_text text,
  payment_terms text,
  usage_rights text,
  signed_brand_at timestamptz,
  signed_creator_at timestamptz,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Chat & negotiation
-- ---------------------------------------------------------------------------
create table public.chat_threads (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid references public.campaigns (id) on delete set null,
  collaboration_id uuid references public.collaborations (id) on delete set null,
  brand_id uuid not null references public.profiles (id) on delete cascade,
  creator_id uuid not null references public.profiles (id) on delete cascade,
  locked boolean not null default false,
  created_at timestamptz not null default now(),
  unique (brand_id, creator_id, campaign_id)
);

create table public.chat_messages (
  id uuid primary key default gen_random_uuid(),
  thread_id uuid not null references public.chat_threads (id) on delete cascade,
  sender_id uuid references public.profiles (id),
  type text not null default 'text' check (type in ('text', 'offer', 'system')),
  body text,
  offer jsonb,
  created_at timestamptz not null default now()
);
create index chat_messages_thread_idx on public.chat_messages (thread_id, created_at);

-- ---------------------------------------------------------------------------
-- Calendar & notifications
-- ---------------------------------------------------------------------------
create table public.calendar_events (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles (id) on delete cascade,
  collaboration_id uuid references public.collaborations (id) on delete cascade,
  event_date date not null,
  title text not null,
  event_type text not null,
  created_at timestamptz not null default now()
);
create index calendar_events_profile_idx on public.calendar_events (profile_id, event_date);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles (id) on delete cascade,
  category text not null,
  title text not null,
  sub text,
  link_route text,
  unread boolean not null default true,
  created_at timestamptz not null default now()
);
create index notifications_profile_idx on public.notifications (profile_id, created_at desc);

-- ---------------------------------------------------------------------------
-- Row-Level Security
-- ---------------------------------------------------------------------------
alter table public.creator_profiles enable row level security;
alter table public.social_accounts enable row level security;
alter table public.creator_services enable row level security;
alter table public.portfolio_items enable row level security;
alter table public.reviews enable row level security;
alter table public.campaigns enable row level security;
alter table public.campaign_applications enable row level security;
alter table public.collaborations enable row level security;
alter table public.deliverables enable row level security;
alter table public.agreements enable row level security;
alter table public.chat_threads enable row level security;
alter table public.chat_messages enable row level security;
alter table public.calendar_events enable row level security;
alter table public.notifications enable row level security;
alter table public.wallet_transactions enable row level security;

-- creator_profiles: owner manages their own row; anyone authenticated can view
-- a public creator profile (matches the prototype's discovery/marketplace);
-- admins see everything.
create policy "creator_profiles: owner manages own" on public.creator_profiles
  for all
  using (auth.uid() = profile_id or public.is_admin())
  with check (auth.uid() = profile_id or public.is_admin());
create policy "creator_profiles: public profiles are readable" on public.creator_profiles
  for select
  using (is_public = true);

create policy "social_accounts: owner manages own" on public.social_accounts
  for all
  using (auth.uid() = creator_id or public.is_admin())
  with check (auth.uid() = creator_id or public.is_admin());
create policy "social_accounts: readable with public profile" on public.social_accounts
  for select
  using (exists (select 1 from public.creator_profiles cp where cp.profile_id = creator_id and cp.is_public));

create policy "creator_services: owner manages own" on public.creator_services
  for all
  using (auth.uid() = creator_id or public.is_admin())
  with check (auth.uid() = creator_id or public.is_admin());
create policy "creator_services: readable with public profile" on public.creator_services
  for select
  using (exists (select 1 from public.creator_profiles cp where cp.profile_id = creator_id and cp.is_public));

create policy "portfolio_items: owner manages own" on public.portfolio_items
  for all
  using (auth.uid() = creator_id or public.is_admin())
  with check (auth.uid() = creator_id or public.is_admin());
create policy "portfolio_items: readable with public profile" on public.portfolio_items
  for select
  using (exists (select 1 from public.creator_profiles cp where cp.profile_id = creator_id and cp.is_public));

create policy "reviews: participants + admin manage" on public.reviews
  for all
  using (auth.uid() = reviewer_id or auth.uid() = reviewee_id or public.is_admin())
  with check (auth.uid() = reviewer_id or public.is_admin());
create policy "reviews: public read" on public.reviews
  for select
  using (true);

-- campaigns: brand owns; creators can read published/open campaigns; admin all
create policy "campaigns: brand manages own" on public.campaigns
  for all
  using (auth.uid() = brand_id or public.is_admin())
  with check (auth.uid() = brand_id or public.is_admin());
create policy "campaigns: creators read published" on public.campaigns
  for select
  using (
    visibility = 'public'
    and status in ('published', 'applications_open')
  );

create policy "campaign_applications: creator manages own" on public.campaign_applications
  for all
  using (auth.uid() = creator_id or public.is_admin())
  with check (auth.uid() = creator_id or public.is_admin());
create policy "campaign_applications: brand reads applications to their campaigns" on public.campaign_applications
  for select
  using (exists (select 1 from public.campaigns c where c.id = campaign_id and c.brand_id = auth.uid()));
create policy "campaign_applications: brand updates status on their campaigns" on public.campaign_applications
  for update
  using (exists (select 1 from public.campaigns c where c.id = campaign_id and c.brand_id = auth.uid()));

create policy "collaborations: participants manage" on public.collaborations
  for all
  using (auth.uid() = brand_id or auth.uid() = creator_id or public.is_admin())
  with check (auth.uid() = brand_id or auth.uid() = creator_id or public.is_admin());

create policy "deliverables: collaboration participants manage" on public.deliverables
  for all
  using (exists (select 1 from public.collaborations co where co.id = collaboration_id and (co.brand_id = auth.uid() or co.creator_id = auth.uid())) or public.is_admin())
  with check (exists (select 1 from public.collaborations co where co.id = collaboration_id and (co.brand_id = auth.uid() or co.creator_id = auth.uid())) or public.is_admin());

create policy "agreements: collaboration participants manage" on public.agreements
  for all
  using (exists (select 1 from public.collaborations co where co.id = collaboration_id and (co.brand_id = auth.uid() or co.creator_id = auth.uid())) or public.is_admin())
  with check (exists (select 1 from public.collaborations co where co.id = collaboration_id and (co.brand_id = auth.uid() or co.creator_id = auth.uid())) or public.is_admin());

create policy "chat_threads: participants manage" on public.chat_threads
  for all
  using (auth.uid() = brand_id or auth.uid() = creator_id or public.is_admin())
  with check (auth.uid() = brand_id or auth.uid() = creator_id or public.is_admin());

create policy "chat_messages: thread participants manage" on public.chat_messages
  for all
  using (exists (select 1 from public.chat_threads t where t.id = thread_id and (t.brand_id = auth.uid() or t.creator_id = auth.uid())) or public.is_admin())
  with check (exists (select 1 from public.chat_threads t where t.id = thread_id and (t.brand_id = auth.uid() or t.creator_id = auth.uid())) or public.is_admin());

create policy "calendar_events: owner manages own" on public.calendar_events
  for all
  using (auth.uid() = profile_id or public.is_admin())
  with check (auth.uid() = profile_id or public.is_admin());

create policy "notifications: owner manages own" on public.notifications
  for all
  using (auth.uid() = profile_id or public.is_admin())
  with check (auth.uid() = profile_id or public.is_admin());

create policy "wallet_transactions: owner reads own" on public.wallet_transactions
  for select
  using (auth.uid() = profile_id or public.is_admin());
create policy "wallet_transactions: admin inserts" on public.wallet_transactions
  for insert
  with check (public.is_admin());

-- Auto-create a creator_profiles row when a creator account activates.
create or replace function public.handle_creator_activated()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  if new.account_type = 'creator' and new.status = 'active' and old.status is distinct from 'active' then
    insert into public.creator_profiles (profile_id)
    values (new.id)
    on conflict (profile_id) do nothing;
  end if;
  return new;
end;
$$;

create trigger on_profile_creator_activated
  after update of status on public.profiles
  for each row
  execute function public.handle_creator_activated();
