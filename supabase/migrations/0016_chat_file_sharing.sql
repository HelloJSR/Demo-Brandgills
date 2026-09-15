-- Chat file sharing: lets either party attach a file (brief, mockup, etc.)
-- directly in a collaboration's chat thread.

alter table public.chat_messages drop constraint if exists chat_messages_type_check;
alter table public.chat_messages add constraint chat_messages_type_check
  check (type in ('text', 'offer', 'system', 'file'));
alter table public.chat_messages add column if not exists file jsonb;

-- Public bucket (matches creator-media/campaign-media) — write access is
-- restricted to the two participants of the collaboration the file is
-- shared under; anyone with the object's path can read it, same trust
-- level as this app's other uploaded media.
insert into storage.buckets (id, name, public)
values ('chat-files', 'chat-files', true)
on conflict (id) do nothing;

create policy "chat-files: public read"
  on storage.objects for select
  using (bucket_id = 'chat-files');

create policy "chat-files: collaboration participants upload"
  on storage.objects for insert
  with check (
    bucket_id = 'chat-files'
    and exists (
      select 1 from public.collaborations c
      where c.id::text = (storage.foldername(name))[1]
        and (c.brand_id = auth.uid() or c.creator_id = auth.uid())
    )
  );
