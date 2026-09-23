-- BrandGills — country picked at signup.
--
-- The registration form now asks for the user's country; it decides which
-- currency every amount is shown in (amounts stay stored in INR — see
-- apps/web/src/lib/currency.ts). handle_new_user() copies it onto the
-- profile (any 2-letter ISO country code).
-- Same function as 0034_signup_roles.sql plus the country column.
-- Run after 0036_access_control.sql.

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = public
as $$
declare
  requested text := new.raw_user_meta_data ->> 'account_type';
  business text := new.raw_user_meta_data ->> 'business_type';
  picked_country text := upper(coalesce(new.raw_user_meta_data ->> 'country', ''));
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

  -- Any ISO-3166 alpha-2 code (the app validates it against its country list).
  if picked_country !~ '^[A-Z]{2}$' then
    picked_country := null;
  end if;

  if nullif(new.raw_user_meta_data ->> 'referral_code', '') is not null then
    select id into referrer
    from public.profiles
    where referral_code = upper(new.raw_user_meta_data ->> 'referral_code')
      and account_type = 'sales';
  end if;

  insert into public.profiles (id, account_type, full_name, business_name, username, mobile, category, country, referred_by, metadata)
  values (
    new.id,
    acct,
    new.raw_user_meta_data ->> 'full_name',
    new.raw_user_meta_data ->> 'business_name',
    new.raw_user_meta_data ->> 'username',
    new.raw_user_meta_data ->> 'mobile',
    new.raw_user_meta_data ->> 'category',
    picked_country,
    referrer,
    meta
  );
  return new;
end;
$$;
