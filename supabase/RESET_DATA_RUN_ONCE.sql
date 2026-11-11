-- BrandGills: reset the website to a clean start.
--
-- Run this in the Supabase SQL Editor (Project -> SQL Editor -> New query -> paste -> Run).
-- WARNING: this DELETES DATA PERMANENTLY. A copy of every table was saved first in
--   X:\project 1\brandgills-saas-main\db-backup-2026-10-15\
--
-- It keeps:  the ONE admin account, platform_settings, credit_packages, cms_entries
--            (Terms, Privacy), geo_cache and admin_audit_log.
-- It deletes: every other login (creators, brands, agencies, sales) and everything they entered
--             (campaigns, applications, collaborations, chats, agreements, deliverables, payments,
--             wallet and credit history, notifications, support, reviews, social accounts, documents,
--             WhatsApp and Email data), the sample events, and the membership plans
--             (the admin creates them again by hand).
-- It stops without changing anything if there is not exactly one admin.
--
-- Uploaded FILES are not touched by SQL: empty the storage buckets in Supabase -> Storage
-- (creator-media, campaign-media, creator-licenses, chat-files, brand-media, brand-documents,
--  agreement-signatures, ai-media, deliverable-files, sales-media, wa-media): open each bucket,
--  select all, Delete.

do $$
declare
  admin_id uuid;
  t text;
  r record;
  keep text[] := array['profiles', 'platform_settings', 'credit_packages', 'cms_entries', 'geo_cache', 'admin_audit_log'];
begin
  if (select count(*) from public.profiles where account_type = 'admin') <> 1 then
    raise exception 'Expected exactly one admin account; nothing was deleted.';
  end if;
  select id into admin_id from public.profiles where account_type = 'admin';

  -- 1. The tables we keep (audit log, settings...) may point at the people being removed
  --    (for example "who this action was about"). Clear those pointers, the rows themselves stay.
  for r in
    select cl.relname as tbl, a.attname as col
    from pg_constraint c
    join pg_class cl on cl.oid = c.conrelid
    join pg_namespace ns on ns.oid = cl.relnamespace and ns.nspname = 'public'
    join pg_attribute a on a.attrelid = c.conrelid and a.attnum = any (c.conkey)
    where c.contype = 'f' and c.confrelid = 'public.profiles'::regclass and cl.relname = any (keep) and cl.relname <> 'profiles'
  loop
    execute format('update public.%I set %I = null where %I <> $1', r.tbl, r.col, r.col) using admin_id;
  end loop;
  update public.profiles set referred_by = null, managed_by = null where id = admin_id;

  -- 2. Everything user-entered, in every other table. Done before the logins are removed,
  --    so no leftover row can block that.
  for t in
    select tablename from pg_tables where schemaname = 'public' and tablename <> all (keep)
  loop
    execute format('truncate table public.%I restart identity cascade', t);
  end loop;

  -- 3. Every other login (their profiles go with them).
  delete from auth.users where id <> admin_id;

  -- 4. Safety net: the admin must still be there, otherwise undo everything.
  if not exists (select 1 from public.profiles where id = admin_id and account_type = 'admin') then
    raise exception 'The admin profile would be lost; rolled back.';
  end if;
end;
$$;

-- What is left (should be: 1 profile, plus the kept settings tables).
select 'profiles' as table_name, count(*) from public.profiles
union all select 'auth.users', count(*) from auth.users
union all select 'platform_settings', count(*) from public.platform_settings
union all select 'credit_packages', count(*) from public.credit_packages
union all select 'cms_entries', count(*) from public.cms_entries
union all select 'campaigns', count(*) from public.campaigns
union all select 'membership_plans', count(*) from public.membership_plans;
