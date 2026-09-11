-- BrandGills — Campaign Briefs: brands post a broadcast brief (budget,
-- creator slots, platform/follower requirements) that creators can later
-- discover and apply to, distinct from the 1:1 Collaboration invite flow.
-- campaigns/campaign_applications tables already existed (0002) but were
-- never given dedicated columns for slot-based briefs or a UI.

alter table public.campaigns add column category text;
alter table public.campaigns add column creator_slots integer not null default 1 check (creator_slots > 0);
alter table public.campaigns add column location text;
alter table public.campaigns add column follower_tier text;
alter table public.campaigns add column execution_mode text;
-- Per-selected-format detail fields (e.g. Reel -> duration + count) captured
-- on the create-campaign form; see CONTENT_FORMAT_FIELDS in packages/shared.
alter table public.campaigns add column content_requirements jsonb not null default '[]'::jsonb;
alter table public.campaigns add column cover_url text;

-- Storage bucket for campaign cover/product photos — public bucket (visible
-- to creators browsing briefs) with write access restricted to the owning
-- brand's own folder, same pattern as creator-media (0005).
insert into storage.buckets (id, name, public)
values ('campaign-media', 'campaign-media', true)
on conflict (id) do nothing;

create policy "campaign-media: public read"
  on storage.objects for select
  using (bucket_id = 'campaign-media');

create policy "campaign-media: owner uploads to own folder"
  on storage.objects for insert
  with check (bucket_id = 'campaign-media' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "campaign-media: owner updates own folder"
  on storage.objects for update
  using (bucket_id = 'campaign-media' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "campaign-media: owner deletes own folder"
  on storage.objects for delete
  using (bucket_id = 'campaign-media' and (storage.foldername(name))[1] = auth.uid()::text);
