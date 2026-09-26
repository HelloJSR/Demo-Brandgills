-- BrandGills — agreement version history.
--
-- Every time the brand sends (or re-sends after edits / a rejection) an
-- agreement, a snapshot of its terms is stored here. Both parties see the
-- history on the agreement page, with what changed between versions.
-- Run after 0042_creator_certifications.sql.

create table if not exists public.agreement_versions (
  id uuid primary key default gen_random_uuid(),
  agreement_id uuid not null references public.agreements (id) on delete cascade,
  version int not null,
  amount numeric(12, 2) not null,
  scope_of_work text,
  deliverables_text text,
  payment_terms text,
  usage_rights text,
  additional_terms text,
  sent_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  unique (agreement_id, version)
);

create index if not exists agreement_versions_agreement_idx on public.agreement_versions (agreement_id, version);

alter table public.agreement_versions enable row level security;

-- Both parties of the collaboration (and admins) can read.
create policy "agreement_versions: participants read"
  on public.agreement_versions for select
  using (
    exists (
      select 1
      from public.agreements a
      join public.collaborations co on co.id = a.collaboration_id
      where a.id = agreement_versions.agreement_id
        and (co.brand_id = auth.uid() or co.creator_id = auth.uid())
    )
    or public.is_admin()
  );

-- Only the brand of the collaboration writes versions (on send).
create policy "agreement_versions: brand insert"
  on public.agreement_versions for insert
  with check (
    exists (
      select 1
      from public.agreements a
      join public.collaborations co on co.id = a.collaboration_id
      where a.id = agreement_versions.agreement_id
        and co.brand_id = auth.uid()
    )
  );
