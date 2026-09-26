-- BrandGills — credit validity / expiry.
--
-- Admin sets "credits valid for N days" (platform_settings.settings ->
-- credits -> validity_days; 0 = never expire). Purchased and membership
-- credits are stamped with expires_at when they're added. Expired, unspent
-- credits are written off as a 'credit_expiry' debit by expire_credits(),
-- which runs lazily: before every unlock_access() spend and whenever the
-- wallet is opened.
--
-- Spending rule (user-friendly): a spend always uses the credits that expire
-- soonest first; credits without an expiry (older grants, refunds) are used
-- last. Run after 0043_agreement_versions.sql.

alter table public.credit_transactions
  add column if not exists expires_at timestamptz;

create index if not exists credit_transactions_expiry_idx
  on public.credit_transactions (profile_id, expires_at)
  where expires_at is not null;

-- ---------------------------------------------------------------------------
-- Stamp expiry on purchased / membership credits
-- ---------------------------------------------------------------------------
create or replace function public.stamp_credit_expiry()
returns trigger
language plpgsql
security definer set search_path = public
as $$
declare
  days integer;
begin
  if new.direction = 'credit' and new.expires_at is null and new.type in ('credit_purchase', 'membership_credits') then
    select nullif(settings -> 'credits' ->> 'validity_days', '')::integer into days from public.platform_settings where id;
    if days is not null and days > 0 then
      new.expires_at := coalesce(new.created_at, now()) + make_interval(days => days);
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists credit_transactions_stamp_expiry on public.credit_transactions;
create trigger credit_transactions_stamp_expiry
  before insert on public.credit_transactions
  for each row execute function public.stamp_credit_expiry();

-- ---------------------------------------------------------------------------
-- expire_credits(profile) → { expired, next_amount, next_expires_at }
-- Replays the ledger (credits are lots, spends use the soonest-expiring lot
-- first), writes off whatever has expired and isn't recorded yet, and
-- reports the next batch that is about to expire.
-- ---------------------------------------------------------------------------
create or replace function public.expire_credits(p_profile uuid)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  amts integer[] := '{}';
  exps timestamptz[] := '{}';
  r record;
  i integer;
  best integer;
  need integer;
  take integer;
  expired integer := 0;
  recorded integer;
  bal integer;
  due integer;
  next_at timestamptz;
  next_amt integer := 0;
begin
  select credits into bal from public.profiles where id = p_profile for update;
  if bal is null then
    return jsonb_build_object('expired', 0);
  end if;

  for r in
    select amount, direction, type, expires_at, created_at
    from public.credit_transactions
    where profile_id = p_profile
    order by created_at, id
  loop
    for i in 1 .. coalesce(array_length(amts, 1), 0) loop
      if amts[i] > 0 and exps[i] is not null and exps[i] <= r.created_at then
        expired := expired + amts[i];
        amts[i] := 0;
      end if;
    end loop;

    continue when r.type = 'credit_expiry';

    if r.direction = 'credit' then
      amts := array_append(amts, r.amount);
      exps := array_append(exps, r.expires_at);
    else
      need := r.amount;
      while need > 0 loop
        best := null;
        for i in 1 .. coalesce(array_length(amts, 1), 0) loop
          if amts[i] > 0 and (
            best is null
            or (exps[i] is not null and (exps[best] is null or exps[i] < exps[best]))
          ) then
            best := i;
          end if;
        end loop;
        exit when best is null;
        take := least(need, amts[best]);
        amts[best] := amts[best] - take;
        need := need - take;
      end loop;
    end if;
  end loop;

  for i in 1 .. coalesce(array_length(amts, 1), 0) loop
    if amts[i] > 0 and exps[i] is not null then
      if exps[i] <= now() then
        expired := expired + amts[i];
        amts[i] := 0;
      elsif next_at is null or exps[i] < next_at then
        next_at := exps[i];
      end if;
    end if;
  end loop;
  if next_at is not null then
    for i in 1 .. coalesce(array_length(amts, 1), 0) loop
      if amts[i] > 0 and exps[i] is not null and date_trunc('day', exps[i]) = date_trunc('day', next_at) then
        next_amt := next_amt + amts[i];
      end if;
    end loop;
  end if;

  select coalesce(sum(amount), 0) into recorded
  from public.credit_transactions
  where profile_id = p_profile and type = 'credit_expiry';

  due := least(expired - recorded, bal);
  if due > 0 then
    insert into public.credit_transactions (profile_id, type, description, amount, direction)
    values (p_profile, 'credit_expiry', due || ' unused credit' || case when due = 1 then '' else 's' end || ' expired', due, 'debit');
  end if;

  return jsonb_build_object(
    'expired', greatest(due, 0),
    'next_amount', least(next_amt, greatest(bal - greatest(due, 0), 0)),
    'next_expires_at', next_at
  );
end;
$$;

revoke all on function public.expire_credits(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- unlock_access: write off expired credits before checking the balance
-- ---------------------------------------------------------------------------
create or replace function public.unlock_access(p_profile uuid, p_rule text, p_target text, p_cost integer)
returns text
language plpgsql
security definer set search_path = public
as $$
declare
  balance integer;
begin
  if exists (select 1 from public.access_unlocks where profile_id = p_profile and rule_key = p_rule and target_id = p_target) then
    return 'already_unlocked';
  end if;

  if p_cost > 0 then
    perform public.expire_credits(p_profile);
  end if;

  select credits into balance from public.profiles where id = p_profile for update;
  if balance is null then
    raise exception 'profile_not_found';
  end if;
  if p_cost > 0 and balance < p_cost then
    raise exception 'insufficient_credits';
  end if;

  if p_cost > 0 then
    insert into public.credit_transactions (profile_id, type, description, amount, direction)
    values (p_profile, 'access_unlock', 'Unlocked: ' || replace(p_rule, '_', ' '), p_cost, 'debit');
  end if;

  insert into public.access_unlocks (profile_id, rule_key, target_id, credits_spent)
  values (p_profile, p_rule, p_target, greatest(p_cost, 0));
  return 'unlocked';
end;
$$;

revoke all on function public.unlock_access(uuid, text, text, integer) from public, anon, authenticated;
