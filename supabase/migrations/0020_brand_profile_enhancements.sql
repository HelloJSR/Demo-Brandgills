-- BrandGills — Brand Profile enhancement: brand attribute chips, highlight
-- cards, headquarters, a media gallery, brand style guidelines, a private
-- documents locker, and a lightweight team-invite tracker (records who has
-- been invited and at what role — actual multi-user login against a single
-- brand account is a separate auth project, this only powers the Team tab's
-- invite list so it isn't empty).

alter table public.brand_profiles
  add column headquarters text,
  add column attributes text[] not null default '{}',
  add column highlights jsonb not null default '[]'::jsonb,
  add column gallery_urls text[] not null default '{}',
  add column brand_voice text,
  add column brand_dos text,
  add column brand_donts text,
  add column brand_colors text;

-- ---------------------------------------------------------------------------
-- Documents locker — private bucket, same pattern as creator-licenses (0012):
-- owner-only read/write, admin can read all.
-- ---------------------------------------------------------------------------
create table public.brand_documents (
  id uuid primary key default gen_random_uuid(),
  brand_id uuid not null references public.profiles (id) on delete cascade,
  name text not null,
  file_path text not null,
  file_size integer,
  uploaded_at timestamptz not null default now()
);
create index brand_documents_brand_idx on public.brand_documents (brand_id, uploaded_at desc);
alter table public.brand_documents enable row level security;
create policy "brand_documents: owner manages own" on public.brand_documents
  for all
  using (auth.uid() = brand_id or public.is_admin())
  with check (auth.uid() = brand_id or public.is_admin());

insert into storage.buckets (id, name, public)
values ('brand-documents', 'brand-documents', false)
on conflict (id) do nothing;

create policy "brand-documents: owner uploads to own folder"
  on storage.objects for insert
  with check (bucket_id = 'brand-documents' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "brand-documents: owner reads own folder"
  on storage.objects for select
  using (bucket_id = 'brand-documents' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "brand-documents: owner deletes own folder"
  on storage.objects for delete
  using (bucket_id = 'brand-documents' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "brand-documents: admin reads all"
  on storage.objects for select
  using (bucket_id = 'brand-documents' and public.is_admin());

-- ---------------------------------------------------------------------------
-- Team invites
-- ---------------------------------------------------------------------------
create table public.brand_team_invites (
  id uuid primary key default gen_random_uuid(),
  brand_id uuid not null references public.profiles (id) on delete cascade,
  email text not null,
  role text not null default 'viewer' check (role in ('admin', 'editor', 'viewer')),
  status text not null default 'pending' check (status in ('pending', 'accepted', 'revoked')),
  invited_at timestamptz not null default now(),
  unique (brand_id, email)
);
alter table public.brand_team_invites enable row level security;
create policy "brand_team_invites: owner manages own" on public.brand_team_invites
  for all
  using (auth.uid() = brand_id or public.is_admin())
  with check (auth.uid() = brand_id or public.is_admin());
