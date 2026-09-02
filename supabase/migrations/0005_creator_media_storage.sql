-- BrandGills — storage bucket for creator-uploaded photos (cover/profile
-- image). Public bucket so profiles and media kits are viewable by brands
-- without signed URLs; write access is restricted to the owner's own folder.

insert into storage.buckets (id, name, public)
values ('creator-media', 'creator-media', true)
on conflict (id) do nothing;

create policy "creator-media: public read"
  on storage.objects for select
  using (bucket_id = 'creator-media');

create policy "creator-media: owner uploads to own folder"
  on storage.objects for insert
  with check (bucket_id = 'creator-media' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "creator-media: owner updates own folder"
  on storage.objects for update
  using (bucket_id = 'creator-media' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "creator-media: owner deletes own folder"
  on storage.objects for delete
  using (bucket_id = 'creator-media' and (storage.foldername(name))[1] = auth.uid()::text);
