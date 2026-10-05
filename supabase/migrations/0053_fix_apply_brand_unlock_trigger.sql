-- BrandGills — fix "missing FROM-clause entry for table
-- "enforce_brand_unlock_on_apply"" when a creator submits an application.
--
-- The trigger function from 0036 compared a column to its own local variable
-- with a function-qualified name (enforce_brand_unlock_on_apply.rule_key).
-- Inside the query Postgres reads that as a table reference and fails, so
-- every application insert by a creator errored out. The variable is renamed
-- (v_rule_key) so it can't be confused with the access_unlocks.rule_key column.
-- Behaviour is unchanged. Run after 0052_verification_documents.sql.

create or replace function public.enforce_brand_unlock_on_apply()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  ctype text;
  v_rule_key text;
  v_locked boolean;
begin
  if public.is_admin() or current_user not in ('authenticated', 'anon') then
    return new;
  end if;
  select campaign_type::text into ctype from public.campaigns where id = new.campaign_id;
  v_rule_key := case when ctype = 'barter' then 'brand_identity_barter' else 'brand_identity_paid' end;
  select coalesce((settings -> 'access' -> v_rule_key ->> 'locked')::boolean, true) into v_locked
  from public.platform_settings where id = true;
  if coalesce(v_locked, true) and not exists (
    select 1 from public.access_unlocks au
    where au.profile_id = new.creator_id and au.rule_key = v_rule_key and au.target_id = new.campaign_id::text
  ) then
    raise exception 'Unlock this campaign''s brand before applying.';
  end if;
  return new;
end;
$$;
