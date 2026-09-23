-- BrandGills — richer admin announcements: banner image, call-to-action,
-- an optional schedule (single day or date range, with times) and venue
-- details, plus an "event" type. Run after 0032_admin_portal.sql.

alter table public.announcements drop constraint if exists announcements_kind_check;
alter table public.announcements
  add constraint announcements_kind_check
  check (kind in ('announcement', 'maintenance', 'feature', 'promotion', 'event'));

alter table public.announcements
  add column if not exists image_url text,
  add column if not exists cta_label text,
  add column if not exists cta_url text,
  add column if not exists schedule_mode text not null default 'none' check (schedule_mode in ('none', 'single', 'range')),
  add column if not exists event_starts_at timestamptz,
  add column if not exists event_ends_at timestamptz,
  add column if not exists venue_name text,
  add column if not exists venue_address text,
  add column if not exists venue_map_url text,
  -- Where it happens: nowhere specific, a physical venue, or online via a
  -- shared link (with an optional meeting code / passcode).
  add column if not exists location_mode text not null default 'none' check (location_mode in ('none', 'venue', 'online')),
  add column if not exists online_url text,
  add column if not exists online_code text,
  add column if not exists updated_at timestamptz not null default now();

-- Announcements saved with a venue before location_mode existed.
update public.announcements
set location_mode = 'venue'
where location_mode = 'none' and (venue_name is not null or venue_address is not null);

drop trigger if exists announcements_set_updated_at on public.announcements;
create trigger announcements_set_updated_at
  before update on public.announcements
  for each row
  execute function public.set_updated_at();

-- Public bucket for announcement banners. Anyone can view (the banners show
-- in every portal); only admins can upload/replace/delete. Uploaded straight
-- from the admin's browser, so large images don't hit the server-action
-- body limit.
insert into storage.buckets (id, name, public)
values ('announcement-media', 'announcement-media', true)
on conflict (id) do nothing;

drop policy if exists "announcement-media: public read" on storage.objects;
create policy "announcement-media: public read"
  on storage.objects for select
  using (bucket_id = 'announcement-media');

drop policy if exists "announcement-media: admins upload" on storage.objects;
create policy "announcement-media: admins upload"
  on storage.objects for insert
  with check (bucket_id = 'announcement-media' and public.is_admin());

drop policy if exists "announcement-media: admins update" on storage.objects;
create policy "announcement-media: admins update"
  on storage.objects for update
  using (bucket_id = 'announcement-media' and public.is_admin());

drop policy if exists "announcement-media: admins delete" on storage.objects;
create policy "announcement-media: admins delete"
  on storage.objects for delete
  using (bucket_id = 'announcement-media' and public.is_admin());
