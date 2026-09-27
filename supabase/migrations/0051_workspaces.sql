-- BrandGills — brand workspaces: team members + agency client brands.
--
-- A "workspace" is a brand account (profiles row, account_type 'brand').
-- People other than the account itself work inside it through
-- workspace_members:
--   * Brand team members — teammates invited by the brand (admin / editor /
--     viewer), each signing in with their own login.
--   * Agencies — an agency account creates "client brand" workspaces and is
--     their owner member, switching between them from one login.
--
-- Nothing existing is rewritten: every rule below is an ADDITIONAL
-- permissive policy (Postgres ORs permissive policies), so the owner's own
-- access is exactly as before and members get access through
-- public.acts_for(). Membership rows are written only by the server
-- (service role) after it checks the caller's own role.
-- Run after 0050_admin_role_rls.sql.

create table if not exists public.workspace_members (
  workspace_id uuid not null references public.profiles (id) on delete cascade,
  member_id uuid not null references public.profiles (id) on delete cascade,
  role text not null check (role in ('owner', 'admin', 'editor', 'viewer')),
  status text not null default 'active' check (status in ('active', 'removed')),
  invited_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (workspace_id, member_id)
);
create index if not exists workspace_members_member_idx on public.workspace_members (member_id) where status = 'active';

-- Client brands created by an agency point back at it (null for normal brands).
alter table public.profiles
  add column if not exists managed_by uuid references public.profiles (id) on delete set null;

-- ---------------------------------------------------------------------------
-- acts_for(workspace, min_role): the caller is the workspace itself, or an
-- active member with at least that role (viewer < editor < admin < owner).
-- ---------------------------------------------------------------------------
create or replace function public.acts_for(p_workspace uuid, p_min text default 'viewer')
returns boolean
language sql
stable
security definer set search_path = public
as $$
  select p_workspace is not null and (
    auth.uid() = p_workspace
    or exists (
      select 1 from public.workspace_members m
      where m.workspace_id = p_workspace
        and m.member_id = auth.uid()
        and m.status = 'active'
        and (case m.role when 'owner' then 4 when 'admin' then 3 when 'editor' then 2 else 1 end)
            >= (case p_min when 'owner' then 4 when 'admin' then 3 when 'editor' then 2 else 1 end)
    )
  );
$$;

-- Storage folders are text; anything that isn't a uuid simply doesn't match.
create or replace function public.acts_for_folder(p_folder text, p_min text default 'viewer')
returns boolean
language sql
stable
security definer set search_path = public
as $$
  select case
    when p_folder ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then public.acts_for(p_folder::uuid, p_min)
    else false
  end;
$$;

revoke all on function public.acts_for(uuid, text) from public, anon;
revoke all on function public.acts_for_folder(text, text) from public, anon;
grant execute on function public.acts_for(uuid, text) to authenticated;
grant execute on function public.acts_for_folder(text, text) to authenticated;

alter table public.workspace_members enable row level security;
drop policy if exists "workspace_members: member or workspace admin reads" on public.workspace_members;
create policy "workspace_members: member or workspace admin reads"
  on public.workspace_members for select
  using (member_id = auth.uid() or public.acts_for(workspace_id, 'admin') or public.is_admin());

-- ---------------------------------------------------------------------------
-- Member access to workspace data (added alongside the owner's own rules)
-- ---------------------------------------------------------------------------
do $$
declare
  p record;
begin
  for p in
    select * from (values
      -- (table, policy suffix, command, using, with check)
      ('profiles', 'members read', 'select', 'public.acts_for(id)', null),
      ('profiles', 'workspace admins update', 'update',
        'public.acts_for(id, ''admin'')',
        'public.acts_for(id, ''admin'') and account_type = (select p2.account_type from public.profiles p2 where p2.id = profiles.id) and status = (select p2.status from public.profiles p2 where p2.id = profiles.id)'),

      ('campaigns', 'members read', 'select', 'public.acts_for(brand_id)', null),
      ('campaigns', 'editors manage', 'all', 'public.acts_for(brand_id, ''editor'')', 'public.acts_for(brand_id, ''editor'')'),

      ('campaign_applications', 'members read', 'select', 'exists (select 1 from public.campaigns c where c.id = campaign_id and public.acts_for(c.brand_id))', null),
      ('campaign_applications', 'editors update', 'update', 'exists (select 1 from public.campaigns c where c.id = campaign_id and public.acts_for(c.brand_id, ''editor''))', null),

      ('collaborations', 'members read', 'select', 'public.acts_for(brand_id)', null),
      ('collaborations', 'editors manage', 'all', 'public.acts_for(brand_id, ''editor'')', 'public.acts_for(brand_id, ''editor'')'),

      ('deliverables', 'members read', 'select', 'exists (select 1 from public.collaborations co where co.id = collaboration_id and public.acts_for(co.brand_id))', null),
      ('deliverables', 'editors manage', 'all',
        'exists (select 1 from public.collaborations co where co.id = collaboration_id and public.acts_for(co.brand_id, ''editor''))',
        'exists (select 1 from public.collaborations co where co.id = collaboration_id and public.acts_for(co.brand_id, ''editor''))'),

      ('agreements', 'members read', 'select', 'exists (select 1 from public.collaborations co where co.id = collaboration_id and public.acts_for(co.brand_id))', null),
      ('agreements', 'editors manage', 'all',
        'exists (select 1 from public.collaborations co where co.id = collaboration_id and public.acts_for(co.brand_id, ''editor''))',
        'exists (select 1 from public.collaborations co where co.id = collaboration_id and public.acts_for(co.brand_id, ''editor''))'),

      ('agreement_versions', 'members read', 'select',
        'exists (select 1 from public.agreements a join public.collaborations co on co.id = a.collaboration_id where a.id = agreement_versions.agreement_id and public.acts_for(co.brand_id))', null),
      ('agreement_versions', 'editors insert', 'insert', null,
        'exists (select 1 from public.agreements a join public.collaborations co on co.id = a.collaboration_id where a.id = agreement_versions.agreement_id and public.acts_for(co.brand_id, ''editor''))'),

      ('chat_threads', 'members read', 'select', 'public.acts_for(brand_id)', null),
      ('chat_threads', 'editors manage', 'all', 'public.acts_for(brand_id, ''editor'')', 'public.acts_for(brand_id, ''editor'')'),

      ('chat_messages', 'members read', 'select', 'exists (select 1 from public.chat_threads t where t.id = thread_id and public.acts_for(t.brand_id))', null),
      ('chat_messages', 'editors manage', 'all',
        'exists (select 1 from public.chat_threads t where t.id = thread_id and public.acts_for(t.brand_id, ''editor''))',
        'exists (select 1 from public.chat_threads t where t.id = thread_id and public.acts_for(t.brand_id, ''editor''))'),

      ('creator_unlocks', 'members read', 'select', 'public.acts_for(brand_id)', null),
      ('creator_unlocks', 'editors manage', 'all', 'public.acts_for(brand_id, ''editor'')', 'public.acts_for(brand_id, ''editor'')'),

      ('brand_profiles', 'members read', 'select', 'public.acts_for(profile_id)', null),
      ('brand_profiles', 'workspace admins manage', 'all', 'public.acts_for(profile_id, ''admin'')', 'public.acts_for(profile_id, ''admin'')'),

      ('brand_documents', 'workspace admins manage', 'all', 'public.acts_for(brand_id, ''admin'')', 'public.acts_for(brand_id, ''admin'')'),

      ('marketing_campaigns', 'members read', 'select', 'public.acts_for(brand_id)', null),
      ('marketing_campaigns', 'editors manage', 'all', 'public.acts_for(brand_id, ''editor'')', 'public.acts_for(brand_id, ''editor'')'),

      ('brand_creator_lists', 'members read', 'select', 'public.acts_for(brand_id)', null),
      ('brand_creator_lists', 'editors manage', 'all', 'public.acts_for(brand_id, ''editor'')', 'public.acts_for(brand_id, ''editor'')'),

      ('calendar_events', 'members read', 'select', 'public.acts_for(profile_id)', null),
      ('calendar_events', 'editors manage', 'all', 'public.acts_for(profile_id, ''editor'')', 'public.acts_for(profile_id, ''editor'')'),

      -- Everyone in the workspace sees and can mark its notifications read.
      ('notifications', 'members manage', 'all', 'public.acts_for(profile_id)', 'public.acts_for(profile_id)'),

      ('reviews', 'editors manage', 'all', 'public.acts_for(reviewer_id, ''editor'')', 'public.acts_for(reviewer_id, ''editor'')'),

      ('access_unlocks', 'members read', 'select', 'public.acts_for(profile_id)', null),
      ('ai_usage_logs', 'members read', 'select', 'public.acts_for(profile_id, ''editor'')', null),

      -- Money: workspace admins only.
      ('wallet_transactions', 'workspace admins read', 'select', 'public.acts_for(profile_id, ''admin'')', null),
      ('credit_transactions', 'editors read', 'select', 'public.acts_for(profile_id, ''editor'')', null),
      ('credit_transactions', 'workspace admins insert', 'insert', null, 'public.acts_for(profile_id, ''admin'')'),
      ('membership_subscriptions', 'workspace admins read', 'select', 'public.acts_for(profile_id, ''admin'')', null),

      ('support_tickets', 'editors read', 'select', 'public.acts_for(profile_id, ''editor'')', null),
      ('support_tickets', 'editors open', 'insert', null, 'public.acts_for(profile_id, ''editor'') and status = ''open'' and assigned_to is null'),
      ('support_messages', 'editors read', 'select', 'exists (select 1 from public.support_tickets t where t.id = ticket_id and public.acts_for(t.profile_id, ''editor''))', null),
      ('support_messages', 'editors reply', 'insert', null,
        'is_staff = false and exists (select 1 from public.support_tickets t where t.id = ticket_id and public.acts_for(t.profile_id, ''editor'') and t.status <> ''closed'')')
    ) as t(tbl, suffix, cmd, use_expr, check_expr)
  loop
    if to_regclass('public.' || p.tbl) is null then
      continue;
    end if;
    execute format('drop policy if exists %I on public.%I', p.tbl || ': workspace ' || p.suffix, p.tbl);
    execute format(
      'create policy %I on public.%I for %s %s %s',
      p.tbl || ': workspace ' || p.suffix,
      p.tbl,
      p.cmd,
      case when p.use_expr is null then '' else 'using (' || p.use_expr || ')' end,
      case when p.check_expr is null then '' else 'with check (' || p.check_expr || ')' end
    );
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- Storage: the workspace's own folders
-- ---------------------------------------------------------------------------
drop policy if exists "campaign-media: workspace editors write" on storage.objects;
create policy "campaign-media: workspace editors write" on storage.objects for insert
  with check (bucket_id = 'campaign-media' and public.acts_for_folder((storage.foldername(name))[1], 'editor'));
drop policy if exists "campaign-media: workspace editors update" on storage.objects;
create policy "campaign-media: workspace editors update" on storage.objects for update
  using (bucket_id = 'campaign-media' and public.acts_for_folder((storage.foldername(name))[1], 'editor'));
drop policy if exists "campaign-media: workspace editors delete" on storage.objects;
create policy "campaign-media: workspace editors delete" on storage.objects for delete
  using (bucket_id = 'campaign-media' and public.acts_for_folder((storage.foldername(name))[1], 'editor'));

drop policy if exists "brand-media: workspace admins write" on storage.objects;
create policy "brand-media: workspace admins write" on storage.objects for insert
  with check (bucket_id = 'brand-media' and public.acts_for_folder((storage.foldername(name))[1], 'admin'));
drop policy if exists "brand-media: workspace admins update" on storage.objects;
create policy "brand-media: workspace admins update" on storage.objects for update
  using (bucket_id = 'brand-media' and public.acts_for_folder((storage.foldername(name))[1], 'admin'));
drop policy if exists "brand-media: workspace admins delete" on storage.objects;
create policy "brand-media: workspace admins delete" on storage.objects for delete
  using (bucket_id = 'brand-media' and public.acts_for_folder((storage.foldername(name))[1], 'admin'));

drop policy if exists "brand-documents: workspace admins manage" on storage.objects;
create policy "brand-documents: workspace admins manage" on storage.objects for all
  using (bucket_id = 'brand-documents' and public.acts_for_folder((storage.foldername(name))[1], 'admin'))
  with check (bucket_id = 'brand-documents' and public.acts_for_folder((storage.foldername(name))[1], 'admin'));

drop policy if exists "chat-files: workspace editors upload" on storage.objects;
create policy "chat-files: workspace editors upload" on storage.objects for insert
  with check (
    bucket_id = 'chat-files'
    and exists (
      select 1 from public.collaborations c
      where c.id::text = (storage.foldername(name))[1] and public.acts_for(c.brand_id, 'editor')
    )
  );

-- Signing / reading signed agreements on the brand's behalf: workspace admins.
drop policy if exists "agreement-signatures: workspace admins upload" on storage.objects;
create policy "agreement-signatures: workspace admins upload" on storage.objects for insert
  with check (
    bucket_id = 'agreement-signatures'
    and exists (
      select 1 from public.collaborations co
      where co.id::text = (storage.foldername(name))[1] and public.acts_for(co.brand_id, 'admin')
    )
  );
drop policy if exists "agreement-signatures: workspace members read" on storage.objects;
create policy "agreement-signatures: workspace members read" on storage.objects for select
  using (
    bucket_id = 'agreement-signatures'
    and exists (
      select 1 from public.collaborations co
      where co.id::text = (storage.foldername(name))[1] and public.acts_for(co.brand_id)
    )
  );

-- managed_by is set only by the server (service role) when an agency creates a client brand.
create or replace function public.guard_managed_by()
returns trigger
language plpgsql
as $$
begin
  if current_user in ('authenticated', 'anon') and new.managed_by is distinct from old.managed_by then
    raise exception 'This field can only be changed by BrandGills.';
  end if;
  return new;
end;
$$;

drop trigger if exists profiles_guard_managed_by on public.profiles;
create trigger profiles_guard_managed_by
  before update on public.profiles
  for each row
  execute function public.guard_managed_by();
