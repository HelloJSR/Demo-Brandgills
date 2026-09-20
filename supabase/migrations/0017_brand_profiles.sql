-- BrandGills — Brand Panel: company identity (logo, description, website,
-- social links). Business name / industry / phone already live on
-- public.profiles (business_name / category / mobile) — this table only adds
-- the fields that are brand-specific, mirroring the creator_profiles pattern.

create table public.brand_profiles (
  profile_id uuid primary key references public.profiles (id) on delete cascade,
  tagline text,
  description text,
  website text,
  social_links jsonb not null default '{}'::jsonb,
  logo_url text,
  cover_url text,
  updated_at timestamptz not null default now()
);

create trigger brand_profiles_set_updated_at
  before update on public.brand_profiles
  for each row
  execute function public.set_updated_at();

-- Public bucket for brand logos/cover banners — same shape as creator-media:
-- readable by anyone, writable only into the owner's own folder.
insert into storage.buckets (id, name, public)
values ('brand-media', 'brand-media', true)
on conflict (id) do nothing;

create policy "brand-media: public read"
  on storage.objects for select
  using (bucket_id = 'brand-media');

create policy "brand-media: owner uploads to own folder"
  on storage.objects for insert
  with check (bucket_id = 'brand-media' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "brand-media: owner updates own folder"
  on storage.objects for update
  using (bucket_id = 'brand-media' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "brand-media: owner deletes own folder"
  on storage.objects for delete
  using (bucket_id = 'brand-media' and (storage.foldername(name))[1] = auth.uid()::text);

-- ---------------------------------------------------------------------------
-- Row-Level Security
-- ---------------------------------------------------------------------------
alter table public.brand_profiles enable row level security;

create policy "brand_profiles: owner manages own" on public.brand_profiles
  for all
  using (auth.uid() = profile_id or public.is_admin())
  with check (auth.uid() = profile_id or public.is_admin());

-- Creators who already have a live campaign application or collaboration
-- with this brand can read its identity — the same reach a creator gets to
-- profiles.business_name today via those relations, just extended to the
-- richer brand-profile fields.
create policy "brand_profiles: connected creators can read" on public.brand_profiles
  for select
  using (
    exists (
      select 1 from public.collaborations co
      where co.brand_id = profile_id and co.creator_id = auth.uid()
    )
    or exists (
      select 1 from public.campaign_applications ca
      join public.campaigns c on c.id = ca.campaign_id
      where c.brand_id = profile_id and ca.creator_id = auth.uid()
    )
  );

-- Auto-create a brand_profiles row when a brand account activates, matching
-- handle_creator_activated().
create or replace function public.handle_brand_activated()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  if new.account_type = 'brand' and new.status = 'active' and old.status is distinct from 'active' then
    insert into public.brand_profiles (profile_id)
    values (new.id)
    on conflict (profile_id) do nothing;
  end if;
  return new;
end;
$$;

create trigger on_profile_brand_activated
  after update of status on public.profiles
  for each row
  execute function public.handle_brand_activated();

-- Backfill: brands that are already active today won't fire the trigger
-- above (it only runs on a status transition), so seed their rows now.
insert into public.brand_profiles (profile_id)
select id from public.profiles
where account_type = 'brand' and status = 'active'
on conflict (profile_id) do nothing;
