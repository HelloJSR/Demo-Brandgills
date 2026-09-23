-- BrandGills — who can create which account.
--
-- 1. Security fix: handle_new_user() used to trust `account_type` from the
--    signup metadata, which any caller of the public Supabase Auth API
--    controls — so someone could sign up directly as "admin" (and, after
--    confirming their e-mail, be activated as a full administrator) or as
--    "sales". Public signup can now only ever create creator or brand
--    accounts; admin and sales accounts are provisioned by an administrator.
-- 2. Brand, Agency and Agent are one account type ("brand") sharing the
--    Brand Portal. What the person picked at signup is kept as a label in
--    profiles.metadata.business_type.
-- Run after 0032_admin_portal.sql.

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = public
as $$
declare
  requested text := new.raw_user_meta_data ->> 'account_type';
  business text := new.raw_user_meta_data ->> 'business_type';
  referrer uuid;
  acct account_type;
  meta jsonb := '{}'::jsonb;
begin
  -- Only creator / brand (and the legacy "agency" value, folded into brand)
  -- can come from public signup. Anything else — admin, sales, garbage —
  -- becomes a creator account.
  if requested in ('brand', 'agency') then
    acct := 'brand';
    if requested = 'agency' then
      business := 'agency';
    end if;
    if business not in ('brand', 'agency', 'agent') or business is null then
      business := 'brand';
    end if;
    meta := jsonb_build_object('business_type', business);
  else
    acct := 'creator';
  end if;

  if nullif(new.raw_user_meta_data ->> 'referral_code', '') is not null then
    select id into referrer
    from public.profiles
    where referral_code = upper(new.raw_user_meta_data ->> 'referral_code')
      and account_type = 'sales';
  end if;

  insert into public.profiles (id, account_type, full_name, business_name, username, mobile, category, referred_by, metadata)
  values (
    new.id,
    acct,
    new.raw_user_meta_data ->> 'full_name',
    new.raw_user_meta_data ->> 'business_name',
    new.raw_user_meta_data ->> 'username',
    new.raw_user_meta_data ->> 'mobile',
    new.raw_user_meta_data ->> 'category',
    referrer,
    meta
  );
  return new;
end;
$$;

-- Existing agency accounts join the Brand Portal (labelled as an agency).
update public.profiles
set account_type = 'brand',
    metadata = metadata || jsonb_build_object('business_type', 'agency')
where account_type = 'agency';

-- Existing brand accounts get an explicit label.
update public.profiles
set metadata = metadata || jsonb_build_object('business_type', 'brand')
where account_type = 'brand' and not (metadata ? 'business_type');

-- The brand_profiles row is created when a brand activates; make sure the
-- converted agencies have one too.
insert into public.brand_profiles (profile_id)
select id from public.profiles
where account_type = 'brand' and status = 'active'
on conflict (profile_id) do nothing;
