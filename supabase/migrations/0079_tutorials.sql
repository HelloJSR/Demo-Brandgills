-- Tutorials (Admin → Content & Support → Tutorials): short how-to videos for
-- Brands, Agencies, Creators and the Sales team. They show on each portal's
-- Learn page and behind the "Watch how" button on the pages the admin picks.
-- Server (service role) only — every read and write goes through the app.
-- Safe to run again.

create table if not exists public.tutorial_courses (
  id uuid primary key default gen_random_uuid(),
  slug text unique,
  -- brand courses are also shown to agencies.
  panel text not null check (panel in ('brand', 'agency', 'creator', 'sales')),
  title text not null,
  blurb text not null default '',
  icon text not null default 'rocket',
  visible boolean not null default true,
  sort_order integer not null default 0,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.tutorial_lessons (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.tutorial_courses (id) on delete cascade,
  title text not null,
  video_url text not null,
  provider text not null default 'youtube',
  duration_sec integer not null default 0,
  thumbnail_url text,
  -- Panels that see it: brand / agency / creator / sales.
  audience text[] not null default '{}',
  -- Only show to: { plan: all|free|paid|trial, users: all|new|unverified, country: all|AE|IN… }
  filters jsonb not null default '{}'::jsonb,
  -- [["Short label", "What to do"], …] — also the video's chapters.
  steps jsonb not null default '[]'::jsonb,
  -- { "en": [[seconds, "line"], …], "hi": […] }
  captions jsonb not null default '{}'::jsonb,
  -- Page the "Try it now" button opens, e.g. "/brand/campaigns".
  try_path text,
  -- Pages whose "Watch how" button opens this lesson, e.g. {"/brand/campaigns"}.
  watch_paths text[] not null default '{}',
  status text not null default 'draft' check (status in ('draft', 'published', 'scheduled')),
  publish_at timestamptz,
  sort_order integer not null default 0,
  created_by uuid references public.profiles (id) on delete set null,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists tutorial_lessons_course_idx on public.tutorial_lessons (course_id, sort_order);

-- Where each person is in each lesson.
create table if not exists public.tutorial_progress (
  profile_id uuid not null references public.profiles (id) on delete cascade,
  lesson_id uuid not null references public.tutorial_lessons (id) on delete cascade,
  position_sec integer not null default 0,
  completed_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (profile_id, lesson_id)
);

-- "Was this helpful?" answers.
create table if not exists public.tutorial_feedback (
  id uuid primary key default gen_random_uuid(),
  lesson_id uuid not null references public.tutorial_lessons (id) on delete cascade,
  profile_id uuid references public.profiles (id) on delete set null,
  helpful boolean not null,
  reasons text[] not null default '{}',
  note text,
  fixed_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists tutorial_feedback_lesson_idx on public.tutorial_feedback (lesson_id, created_at desc);

-- One row each time a lesson is opened (Learn page or a "Watch how" button).
create table if not exists public.tutorial_views (
  id bigint generated always as identity primary key,
  lesson_id uuid not null references public.tutorial_lessons (id) on delete cascade,
  profile_id uuid references public.profiles (id) on delete set null,
  source text not null default 'learn' check (source in ('learn', 'watch')),
  page_path text,
  created_at timestamptz not null default now()
);
create index if not exists tutorial_views_time_idx on public.tutorial_views (created_at desc);
create index if not exists tutorial_views_lesson_idx on public.tutorial_views (lesson_id, created_at desc);

-- Settings (one row): per-portal switches, page tips, who can edit.
create table if not exists public.tutorial_settings (
  id integer primary key default 1 check (id = 1),
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
insert into public.tutorial_settings (id) values (1) on conflict (id) do nothing;

alter table public.tutorial_courses enable row level security;
alter table public.tutorial_lessons enable row level security;
alter table public.tutorial_progress enable row level security;
alter table public.tutorial_feedback enable row level security;
alter table public.tutorial_views enable row level security;
alter table public.tutorial_settings enable row level security;

-- Starter courses (empty — the admin adds the videos).
insert into public.tutorial_courses (slug, panel, title, blurb, icon, sort_order) values
  ('brand-start', 'brand', 'Get started', 'Set up your brand, get verified and add credits.', 'rocket', 10),
  ('brand-campaign', 'brand', 'Run a campaign', 'Post a brief, find creators and pick the right ones.', 'campaigns', 20),
  ('brand-work', 'brand', 'Work with creators', 'Agree a price, sign the agreement and approve the content.', 'chatDouble', 30),
  ('brand-ai', 'brand', 'Grow with AI', 'Make posts and run marketing on autopilot.', 'ai', 40),
  ('brand-pay', 'brand', 'Payments & billing', 'Pay creators and download your invoices.', 'wallet', 50),
  ('agency-clients', 'agency', 'Manage client brands', 'Add your clients and switch between them in one click.', 'building', 10),
  ('agency-team', 'agency', 'Team & roles', 'Invite your team and choose who can do what.', 'users', 20),
  ('creator-start', 'creator', 'Get started', 'Build a profile brands want to work with.', 'rocket', 10),
  ('creator-find', 'creator', 'Find work', 'Find collaborations that fit you and apply with a strong pitch.', 'campaigns', 20),
  ('creator-work', 'creator', 'Work with brands', 'Negotiate, sign and deliver like a pro.', 'chatDouble', 30),
  ('creator-paid', 'creator', 'Get paid', 'Your wallet, payouts and membership.', 'wallet', 40),
  ('creator-stand', 'creator', 'Stand out', 'A media kit that wins more deals.', 'star', 50),
  ('sales-start', 'sales', 'Get started', 'Your dashboard and your referral link.', 'rocket', 10),
  ('sales-sell', 'sales', 'Sell BrandGills', 'The demo, the pitch and answers to common questions.', 'campaigns', 20),
  ('sales-earn', 'sales', 'Your earnings', 'How commission works and when you get paid.', 'dirham', 30),
  ('sales-team', 'sales', 'Build a team', 'Invite people and grow your team tree.', 'sales', 40)
on conflict (slug) do nothing;

-- Videos uploaded from the lesson editor (public read, admins write).
insert into storage.buckets (id, name, public, file_size_limit)
values ('tutorial-media', 'tutorial-media', true, 524288000)
on conflict (id) do nothing;

drop policy if exists "tutorial-media: public read" on storage.objects;
create policy "tutorial-media: public read"
  on storage.objects for select
  using (bucket_id = 'tutorial-media');

drop policy if exists "tutorial-media: admins upload" on storage.objects;
create policy "tutorial-media: admins upload"
  on storage.objects for insert
  with check (bucket_id = 'tutorial-media' and public.is_admin());

drop policy if exists "tutorial-media: admins delete" on storage.objects;
create policy "tutorial-media: admins delete"
  on storage.objects for delete
  using (bucket_id = 'tutorial-media' and public.is_admin());
