-- Portfolio banner photo.
alter table public.portfolio_items add column cover_url text;

-- Package description/terms, separate from the deliverables checklist.
alter table public.creator_services add column description text;

-- License & verification workflow. Kept separate from the existing
-- `verified` boolean: a creator submitting a license only ever sets
-- verification_status to 'pending' — only an admin approval flips
-- `verified` to true, so the badge stays honest.
alter table public.creator_profiles
  add column license_number text,
  add column license_document_url text,
  add column verification_status text not null default 'unverified'
    check (verification_status in ('unverified', 'pending', 'verified', 'rejected'));

-- Private bucket for license documents — never publicly readable, unlike
-- creator-media. Owner can upload/read their own file; only admins can read
-- everyone's, to review submissions.
insert into storage.buckets (id, name, public)
values ('creator-licenses', 'creator-licenses', false)
on conflict (id) do nothing;

create policy "creator-licenses: owner uploads to own folder"
  on storage.objects for insert
  with check (bucket_id = 'creator-licenses' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "creator-licenses: owner reads own folder"
  on storage.objects for select
  using (bucket_id = 'creator-licenses' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "creator-licenses: owner updates own folder"
  on storage.objects for update
  using (bucket_id = 'creator-licenses' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "creator-licenses: admin reads all"
  on storage.objects for select
  using (bucket_id = 'creator-licenses' and public.is_admin());
