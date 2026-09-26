-- BrandGills — deliverable files & creator notes.
--
-- Creators can now hand in the actual content (video, photos, screenshots
-- of the live post / insights, PDFs) alongside — or instead of — a link.
-- Their note to the brand gets its own column; `feedback` stays the
-- brand's review comment (it used to carry both).
-- Run after 0038_ai_studio_history.sql.

alter table public.deliverables
  add column if not exists creator_notes text,
  add column if not exists attachments jsonb not null default '[]'::jsonb;

-- Files are uploaded straight from the creator's browser (large videos
-- never pass through a server action), into <collaboration_id>/… — only the
-- collaboration's creator may write there. Public read, same trust level
-- as chat-files: paths contain random ids.
insert into storage.buckets (id, name, public)
values ('deliverable-files', 'deliverable-files', true)
on conflict (id) do nothing;

drop policy if exists "deliverable-files: public read" on storage.objects;
create policy "deliverable-files: public read"
  on storage.objects for select
  using (bucket_id = 'deliverable-files');

drop policy if exists "deliverable-files: creator uploads" on storage.objects;
create policy "deliverable-files: creator uploads"
  on storage.objects for insert
  with check (
    bucket_id = 'deliverable-files'
    and exists (
      select 1 from public.collaborations c
      where c.id::text = (storage.foldername(name))[1]
        and c.creator_id = auth.uid()
    )
  );
