-- BrandGills — country-wise verification documents (creators + brands).
--
-- The admin decides which documents each country needs (stored in
-- platform_settings.settings -> verification). Each upload is one row here,
-- keyed by the requirement's key, so a person replaces a document by
-- uploading it again. Files live in the existing private buckets:
-- creators -> creator-licenses, brands -> brand-documents (folder = profile id).
-- Run after 0051_workspaces.sql.

create table if not exists public.verification_documents (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles (id) on delete cascade,
  audience text not null check (audience in ('creator', 'brand')),
  doc_key text not null,
  label text not null,
  doc_number text,
  file_path text not null,
  status text not null default 'submitted' check (status in ('submitted', 'approved', 'rejected')),
  review_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (profile_id, doc_key)
);
create index if not exists verification_documents_profile_idx on public.verification_documents (profile_id);

alter table public.verification_documents enable row level security;

drop policy if exists "verification_documents: owner reads" on public.verification_documents;
create policy "verification_documents: owner reads" on public.verification_documents for select
  using (auth.uid() = profile_id or public.is_admin() or public.acts_for(profile_id, 'admin'));

-- Owners add / replace their documents; an approved document is locked.
drop policy if exists "verification_documents: owner writes" on public.verification_documents;
create policy "verification_documents: owner writes" on public.verification_documents for insert
  with check (auth.uid() = profile_id and status = 'submitted');
drop policy if exists "verification_documents: owner replaces" on public.verification_documents;
create policy "verification_documents: owner replaces" on public.verification_documents for update
  using (auth.uid() = profile_id and status <> 'approved')
  with check (auth.uid() = profile_id and status = 'submitted');

drop policy if exists "verification_documents: admins review" on public.verification_documents;
create policy "verification_documents: admins review" on public.verification_documents for all
  using (public.is_admin())
  with check (public.is_admin());
