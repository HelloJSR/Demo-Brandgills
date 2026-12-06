-- Membership credits expire when the plan's billing period renews; top-up
-- credits (bought packs, bonuses, refunds, admin grants) don't expire, unless
-- the admin sets a credit validity (Payout rules → credits valid for N days,
-- which still applies to bought packs only).
--
-- The plan is saved on the profile before its credits are added, so a
-- membership credit takes the profile's membership_expires_at. Spends already
-- use the soonest-expiring credits first (expire_credits, migration 0044), so
-- membership credits are used before top-up credits.
-- The dashboard and My Credits show both balances (lib/credit-buckets.ts).

create or replace function public.stamp_credit_expiry()
returns trigger
language plpgsql
security definer set search_path = public
as $$
declare
  days integer;
  plan_end timestamptz;
begin
  if new.direction = 'credit' and new.expires_at is null then
    if new.type = 'membership_credits' then
      select membership_expires_at into plan_end from public.profiles where id = new.profile_id;
      if plan_end is not null and plan_end > coalesce(new.created_at, now()) then
        new.expires_at := plan_end;
      end if;
    elsif new.type = 'credit_purchase' then
      select nullif(settings -> 'credits' ->> 'validity_days', '')::integer into days from public.platform_settings where id;
      if days is not null and days > 0 then
        new.expires_at := coalesce(new.created_at, now()) + make_interval(days => days);
      end if;
    end if;
  end if;
  return new;
end;
$$;
