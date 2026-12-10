-- BrandGills — safe withdrawals (creator payouts).
--
-- Before this, a withdrawal was three separate writes from the app (create the
-- request, debit the wallet, link the two) and an admin's Pay / Reject was a
-- read-then-write. That allowed:
--   * a signed-in user inserting a withdrawal_requests row straight through the
--     public API (any amount, any bank account) with no wallet debit behind it;
--   * two requests at once both passing the balance check (double spend);
--   * Pay + Reject (or Reject twice) on the same request — money sent AND refunded;
--   * the request ↔ ledger link never being saved (users can't UPDATE the table).
--
-- Now every money step runs inside one database function, with the creator's
-- profile row locked, and only the server (service role) may call them:
--   request_withdrawal(...)        creator asks → checks + hold, all or nothing
--   admin_settle_withdrawal(...)   admin: paid | rejected | failed (refunds once)
--
-- Also adds the "failed" status (a payout that bounced after being marked paid
-- goes back to the wallet) and a 24-hour hold after bank details change.
--
-- Safe to run more than once. Run after 0114.

-- ---------------------------------------------------------------------------
-- 1. Table changes
-- ---------------------------------------------------------------------------
alter table public.withdrawal_requests
  add column if not exists platform_fee numeric(12, 2) not null default 0,
  add column if not exists net_amount numeric(12, 2),
  add column if not exists wallet_transaction_id uuid references public.wallet_transactions (id) on delete set null,
  add column if not exists refund_transaction_id uuid references public.wallet_transactions (id) on delete set null,
  -- Second link to profiles: API embeds must now name the creator link,
  -- profiles!withdrawal_requests_creator_id_fkey (lib/admin/geo-scope.ts WITHDRAWAL_OWNER_JOIN).
  add column if not exists processed_by uuid references public.profiles (id) on delete set null,
  add column if not exists payout_reference text;

alter table public.withdrawal_requests drop constraint if exists withdrawal_requests_status_check;
alter table public.withdrawal_requests
  add constraint withdrawal_requests_status_check check (status in ('pending', 'paid', 'rejected', 'failed'));

-- Users may no longer create requests directly; only request_withdrawal() does.
drop policy if exists "withdrawal_requests: creator inserts own" on public.withdrawal_requests;

-- When the payout bank details last changed (a new account waits 24 hours).
-- Kept by a trigger, so a user can't back-date it through the public API.
alter table public.profiles add column if not exists payout_details_updated_at timestamptz;

create or replace function public.stamp_payout_details_change()
returns trigger
language plpgsql
as $$
begin
  if old.payout_method is not null and (
       new.payout_method is distinct from old.payout_method
    or new.payout_bank_account is distinct from old.payout_bank_account
    or new.payout_bank_ifsc is distinct from old.payout_bank_ifsc
    or new.payout_bank_holder_name is distinct from old.payout_bank_holder_name
    or new.payout_iban is distinct from old.payout_iban
    or new.payout_swift is distinct from old.payout_swift
    or new.payout_bank_name is distinct from old.payout_bank_name
  ) then
    new.payout_details_updated_at := now();
  else
    new.payout_details_updated_at := old.payout_details_updated_at;
  end if;
  return new;
end;
$$;

drop trigger if exists profiles_stamp_payout_change on public.profiles;
create trigger profiles_stamp_payout_change
  before update on public.profiles
  for each row
  execute function public.stamp_payout_details_change();

-- ---------------------------------------------------------------------------
-- 2. Link older requests to the wallet debit that reserved them. The old app
--    code tried to save this link with the user's own session, which RLS
--    silently ignored, so it is usually empty. Match each request to the
--    nearest unclaimed withdrawal debit of the same amount, made right after it.
-- ---------------------------------------------------------------------------
do $$
declare
  w record;
  tx uuid;
begin
  for w in
    select id, creator_id, amount, requested_at
    from public.withdrawal_requests
    where wallet_transaction_id is null
    order by requested_at
  loop
    select t.id into tx
    from public.wallet_transactions t
    where t.profile_id = w.creator_id
      and t.type = 'withdrawal'
      and t.direction = 'debit'
      and t.amount = w.amount
      and t.created_at between w.requested_at - interval '1 minute' and w.requested_at + interval '10 minutes'
      and not exists (select 1 from public.withdrawal_requests x where x.wallet_transaction_id = t.id)
    order by abs(extract(epoch from (t.created_at - w.requested_at)))
    limit 1;
    if tx is not null then
      update public.withdrawal_requests set wallet_transaction_id = tx where id = w.id;
    end if;
  end loop;
end;
$$;

create unique index if not exists withdrawal_requests_wallet_tx_uidx
  on public.withdrawal_requests (wallet_transaction_id) where wallet_transaction_id is not null;
create unique index if not exists withdrawal_requests_refund_tx_uidx
  on public.withdrawal_requests (refund_transaction_id) where refund_transaction_id is not null;

-- ---------------------------------------------------------------------------
-- 3. request_withdrawal — the creator asks for a payout.
--    The app works out the fee and minimum from Platform settings and calls
--    this with the service role; everything else is checked here, with the
--    profile row locked so two requests can't both spend the same balance.
--    Errors are raised as short codes the app turns into messages.
-- ---------------------------------------------------------------------------
create or replace function public.request_withdrawal(
  p_profile uuid,
  p_amount numeric,
  p_fee numeric,
  p_min numeric,
  p_hold_hours integer default 24
)
returns public.withdrawal_requests
language plpgsql
security definer set search_path = public
as $$
declare
  p public.profiles%rowtype;
  details jsonb;
  tx_id uuid;
  amt numeric(12, 2) := round(p_amount, 2);
  fee numeric(12, 2) := round(coalesce(p_fee, 0), 2);
  req public.withdrawal_requests%rowtype;
begin
  select * into p from public.profiles where id = p_profile for update;
  if not found then raise exception 'wd_no_profile'; end if;
  if p.account_type::text <> 'creator' then raise exception 'wd_not_creator'; end if;
  if p.status::text <> 'active' then raise exception 'wd_inactive'; end if;
  if p.payout_method is null or p.payout_method not in ('bank', 'iban') then raise exception 'wd_no_bank'; end if;
  if p.payout_details_updated_at is not null and p.payout_details_updated_at > now() - make_interval(hours => greatest(p_hold_hours, 0)) then
    raise exception 'wd_bank_hold';
  end if;
  if amt is null or amt <= 0 then raise exception 'wd_bad_amount'; end if;
  if amt < coalesce(p_min, 0) then raise exception 'wd_below_min'; end if;
  if fee < 0 or fee >= amt then raise exception 'wd_fee'; end if;
  if p.wallet_balance < amt then raise exception 'wd_balance'; end if;
  if exists (select 1 from public.withdrawal_requests where creator_id = p_profile and status = 'pending') then
    raise exception 'wd_pending';
  end if;

  details := case p.payout_method
    when 'iban' then jsonb_build_object(
      'holder_name', coalesce(p.payout_bank_holder_name, ''),
      'iban', coalesce(p.payout_iban, ''),
      'swift', coalesce(p.payout_swift, ''),
      'bank_name', coalesce(p.payout_bank_name, ''))
    else jsonb_build_object(
      'holder_name', coalesce(p.payout_bank_holder_name, ''),
      'account', coalesce(p.payout_bank_account, ''),
      'ifsc', coalesce(p.payout_bank_ifsc, ''))
  end;
  if coalesce(details->>'holder_name', '') = ''
     or (p.payout_method = 'iban' and coalesce(details->>'iban', '') = '')
     or (p.payout_method = 'bank' and (coalesce(details->>'account', '') = '' or coalesce(details->>'ifsc', '') = '')) then
    raise exception 'wd_no_bank';
  end if;

  -- Hold the money (the trigger takes it off wallet_balance) …
  insert into public.wallet_transactions (profile_id, type, description, amount, direction)
  values (p_profile, 'withdrawal',
          case when fee > 0 then 'Withdrawal requested — on hold until approved (platform fee applies)' else 'Withdrawal requested — on hold until approved' end,
          amt, 'debit')
  returning id into tx_id;

  -- … and record the request pointing at that hold, in the same transaction.
  insert into public.withdrawal_requests (creator_id, amount, payout_method, payout_details, platform_fee, net_amount, wallet_transaction_id)
  values (p_profile, amt, p.payout_method, details, fee, amt - fee, tx_id)
  returning * into req;

  return req;
end;
$$;

-- ---------------------------------------------------------------------------
-- 4. admin_settle_withdrawal — an admin finishes a request.
--    'paid'     pending → paid      (money sent from the BrandGills bank)
--    'rejected' pending → rejected  (hold returned to the wallet)
--    'failed'   paid    → failed    (transfer bounced; hold returned)
--    Each request can only move once: the status is checked in the UPDATE
--    itself, so a double-click or two admins at once can't pay and refund.
--    Only super admins and finance admins may do this.
-- ---------------------------------------------------------------------------
create or replace function public.admin_settle_withdrawal(
  p_id uuid,
  p_action text,
  p_admin uuid,
  p_note text default null,
  p_reference text default null,
  p_fee_if_missing numeric default 0
)
returns public.withdrawal_requests
language plpgsql
security definer set search_path = public
as $$
declare
  a record;
  req public.withdrawal_requests%rowtype;
  refund_id uuid;
  fee numeric(12, 2);
begin
  select account_type::text as account_type, status::text as status, admin_role into a
  from public.profiles where id = p_admin;
  if not found or a.account_type <> 'admin' or a.status <> 'active'
     or not (a.admin_role is null or a.admin_role in ('super', 'finance')) then
    raise exception 'wd_not_allowed';
  end if;

  if p_action = 'paid' then
    update public.withdrawal_requests
    set status = 'paid', processed_at = now(), processed_by = p_admin,
        payout_reference = nullif(trim(coalesce(p_reference, '')), ''),
        admin_note = coalesce(nullif(trim(coalesce(p_note, '')), ''), case when nullif(trim(coalesce(p_reference, '')), '') is not null then 'Ref: ' || trim(p_reference) end)
    where id = p_id and status = 'pending' and wallet_transaction_id is not null
    returning * into req;
    if not found then
      if exists (select 1 from public.withdrawal_requests where id = p_id and status = 'pending' and wallet_transaction_id is null) then
        raise exception 'wd_no_hold';
      end if;
      raise exception 'wd_not_pending';
    end if;

    -- Requests from before migration 0057 carry no fee: fix it now.
    if req.net_amount is null then
      fee := least(req.amount, round(coalesce(p_fee_if_missing, 0), 2));
      update public.withdrawal_requests set platform_fee = fee, net_amount = req.amount - fee
      where id = p_id returning * into req;
    end if;

    -- Stamp the fee on the hold, so Transactions can total platform earnings.
    update public.wallet_transactions
    set platform_fee = req.platform_fee,
        description = case when req.platform_fee > 0
          then 'Withdrawal paid — platform fee ' || req.platform_fee || ' deducted, ' || req.net_amount || ' sent'
          else 'Withdrawal paid' end
    where id = req.wallet_transaction_id;

  elsif p_action in ('rejected', 'failed') then
    update public.withdrawal_requests
    set status = p_action, processed_at = now(), processed_by = p_admin,
        admin_note = nullif(trim(coalesce(p_note, '')), '')
    where id = p_id and status = (case when p_action = 'rejected' then 'pending' else 'paid' end)
    returning * into req;
    if not found then raise exception 'wd_not_pending'; end if;

    -- Give the held amount back — only if it was really taken, and only once.
    if req.wallet_transaction_id is not null and req.refund_transaction_id is null then
      insert into public.wallet_transactions (profile_id, type, description, amount, direction)
      values (req.creator_id, 'withdrawal_reversal',
              case when p_action = 'rejected' then 'Withdrawal request declined — amount returned' else 'Withdrawal payout failed — amount returned' end,
              req.amount, 'credit')
      returning id into refund_id;
      update public.withdrawal_requests set refund_transaction_id = refund_id where id = p_id returning * into req;
      if p_action = 'failed' then
        update public.wallet_transactions set platform_fee = 0, description = 'Withdrawal payout failed — returned to wallet'
        where id = req.wallet_transaction_id;
      end if;
    end if;
  else
    raise exception 'wd_bad_action';
  end if;

  return req;
end;
$$;

-- Server only: the app checks who is signed in, then calls these with the service role.
revoke all on function public.request_withdrawal(uuid, numeric, numeric, numeric, integer) from public, anon, authenticated;
revoke all on function public.admin_settle_withdrawal(uuid, text, uuid, text, text, numeric) from public, anon, authenticated;
grant execute on function public.request_withdrawal(uuid, numeric, numeric, numeric, integer) to service_role;
grant execute on function public.admin_settle_withdrawal(uuid, text, uuid, text, text, numeric) to service_role;
