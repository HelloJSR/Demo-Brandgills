-- One plan trial per person, not just per account (lib/membership.ts →
-- planTrialEligibility, lib/plan-trial-billing.ts). Someone who makes a new
-- account with the same details doesn't get another trial:
--   mobile  the same number (last 9 digits, so +971 / 0 / spaces don't matter)
--   email   the same address, ignoring case, "+tags" and Gmail dots
--   card    the same card (Stripe's card fingerprint, kept in trial_billing)
-- Returns which of those matched another account that already had a plan
-- trial, or null. Server only (service role).

create or replace function public.bg_email_key(p_email text)
returns text
language sql
immutable
as $$
  select case
    when p_email is null or position('@' in p_email) = 0 then null
    else (
      with parts as (
        select split_part(split_part(lower(trim(p_email)), '@', 1), '+', 1) as local,
               split_part(lower(trim(p_email)), '@', 2) as domain
      )
      select case when domain in ('gmail.com', 'googlemail.com')
                  then replace(local, '.', '') || '@gmail.com'
                  else local || '@' || domain end
      from parts
    )
  end
$$;

create or replace function public.plan_trial_taken_by(p_profile_id uuid, p_card_fingerprint text default null)
returns text
language sql
stable
security definer
set search_path = public, auth
as $$
  with me as (
    select right(regexp_replace(coalesce(p.mobile, ''), '\D', '', 'g'), 9) as phone,
           public.bg_email_key(u.email) as email
    from public.profiles p
    left join auth.users u on u.id = p.id
    where p.id = p_profile_id
  ),
  others as (
    select distinct s.profile_id
    from public.membership_subscriptions s
    where s.is_trial and s.profile_id <> p_profile_id
  )
  select case
    when exists (
      select 1 from others o join public.profiles p on p.id = o.profile_id, me
      where length(me.phone) >= 8 and right(regexp_replace(coalesce(p.mobile, ''), '\D', '', 'g'), 9) = me.phone
    ) then 'mobile'
    when exists (
      select 1 from others o join auth.users u on u.id = o.profile_id, me
      where me.email is not null and public.bg_email_key(u.email) = me.email
    ) then 'email'
    when nullif(p_card_fingerprint, '') is not null and exists (
      select 1 from public.membership_subscriptions s
      where s.is_trial and s.profile_id <> p_profile_id and s.trial_billing ->> 'fingerprint' = p_card_fingerprint
    ) then 'card'
    else null
  end
$$;

revoke all on function public.plan_trial_taken_by(uuid, text) from public, anon, authenticated;
grant execute on function public.plan_trial_taken_by(uuid, text) to service_role;
