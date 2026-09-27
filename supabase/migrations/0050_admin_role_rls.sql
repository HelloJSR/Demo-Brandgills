-- BrandGills — enforce admin team roles (0048) inside the database too.
--
-- Until now every admin passed every `public.is_admin()` policy, so a
-- limited admin (operations / finance / support / content) was only held back
-- by the app's routes. This adds RESTRICTIVE write policies: they are ANDed
-- with the existing policies and only bite when the caller is an admin whose
-- role doesn't cover that area. Regular users, super admins and the service
-- role are unaffected. Reads are left as they are.
-- Run after 0049_sales_portal.sql (needs profiles.admin_role from 0048).

create or replace function public.admin_has(areas text[])
returns boolean
language plpgsql
stable
security definer set search_path = public
as $$
declare
  r text;
begin
  select admin_role into r
  from public.profiles
  where id = auth.uid() and account_type = 'admin' and status = 'active';
  if not found then
    return false;
  end if;
  return r is null or r = 'super' or r = any (areas);
end;
$$;

revoke all on function public.admin_has(text[]) from public, anon;
grant execute on function public.admin_has(text[]) to authenticated;

-- (table, allowed roles, extra condition that also allows the write)
do $$
declare
  rule record;
  cond text;
begin
  for rule in
    select * from (values
      -- Users & accounts. An admin can always edit their own profile row.
      ('profiles',              array['operations','support','finance'], 'or id = auth.uid()'),
      ('creator_profiles',      array['operations','support'], ''),
      ('brand_profiles',        array['operations','support'], ''),
      ('brand_documents',       array['operations','support'], ''),
      ('social_accounts',       array['operations','support'], ''),
      ('reviews',               array['operations','support'], ''),
      -- Campaigns & collaborations
      ('campaigns',             array['operations','support'], ''),
      ('campaign_applications', array['operations','support'], ''),
      ('collaborations',        array['operations','support','finance'], ''),
      ('deliverables',          array['operations','support'], ''),
      ('agreements',            array['operations','support'], ''),
      ('chat_threads',          array['operations','support'], ''),
      ('chat_messages',         array['operations','support'], ''),
      -- Money
      ('wallet_transactions',   array['finance','operations','support'], ''),
      ('credit_transactions',   array['finance'], ''),
      ('withdrawal_requests',   array['finance'], ''),
      ('platform_settings',     array['finance'], ''),
      ('credit_packages',       array['finance'], ''),
      ('membership_plans',      array['finance'], ''),
      ('membership_subscriptions', array['finance'], ''),
      ('referral_sales',        array['finance'], ''),
      ('sales_targets',         array['finance'], ''),
      ('sales_member_requests', array['finance'], ''),
      -- Content & support
      ('announcements',         array['content','operations'], ''),
      ('cms_entries',           array['content'], ''),
      ('events',                array['content','operations'], ''),
      ('support_tickets',       array['support','operations','content'], ''),
      ('support_messages',      array['support','operations','content'], '')
    ) as t(tbl, areas, extra)
  loop
    if to_regclass('public.' || rule.tbl) is null then
      continue;
    end if;
    cond := format('(not public.is_admin() or public.admin_has(%L::text[]) %s)', rule.areas, rule.extra);

    execute format('drop policy if exists %I on public.%I', rule.tbl || ': admin role insert', rule.tbl);
    execute format('drop policy if exists %I on public.%I', rule.tbl || ': admin role update', rule.tbl);
    execute format('drop policy if exists %I on public.%I', rule.tbl || ': admin role delete', rule.tbl);

    execute format('create policy %I on public.%I as restrictive for insert with check %s', rule.tbl || ': admin role insert', rule.tbl, cond);
    execute format('create policy %I on public.%I as restrictive for update using %s with check %s', rule.tbl || ': admin role update', rule.tbl, cond, cond);
    execute format('create policy %I on public.%I as restrictive for delete using %s', rule.tbl || ': admin role delete', rule.tbl, cond);
  end loop;
end;
$$;
