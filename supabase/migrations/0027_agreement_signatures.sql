-- Real e-signature capture (type or draw, captured client-side as a PNG)
-- instead of the old checkbox-only "sign". Stores the storage path, not a
-- public URL — signatures are sensitive, so they're read back via a signed
-- URL like creator-licenses/brand-documents already do.
alter table public.agreements
  add column if not exists signature_brand_url text,
  add column if not exists signature_creator_url text,
  add column if not exists rejected_at timestamptz,
  add column if not exists rejected_by uuid references public.profiles (id),
  add column if not exists rejection_reason text;

-- Private bucket, same shape as creator-licenses (0012) / brand-documents
-- (0020): folder = collaboration_id, only that collaboration's brand or
-- creator (or an admin) can read/write inside it.
insert into storage.buckets (id, name, public)
values ('agreement-signatures', 'agreement-signatures', false)
on conflict (id) do nothing;

create policy "agreement-signatures: participants upload"
  on storage.objects for insert
  with check (
    bucket_id = 'agreement-signatures'
    and exists (
      select 1 from public.collaborations co
      where co.id::text = (storage.foldername(name))[1]
        and (co.brand_id = auth.uid() or co.creator_id = auth.uid())
    )
  );

create policy "agreement-signatures: participants read"
  on storage.objects for select
  using (
    bucket_id = 'agreement-signatures'
    and (
      exists (
        select 1 from public.collaborations co
        where co.id::text = (storage.foldername(name))[1]
          and (co.brand_id = auth.uid() or co.creator_id = auth.uid())
      )
      or public.is_admin()
    )
  );
