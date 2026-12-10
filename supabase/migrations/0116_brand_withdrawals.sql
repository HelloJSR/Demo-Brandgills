-- BrandGills — brands and agencies can withdraw too (Refund to bank).
--
-- Same flow as creator withdrawals (migration 0115): request → hold → admin
-- Paid / Reject / Failed. Only the free wallet balance can be taken out —
-- money secured for campaigns and collaborations has already left
-- wallet_balance. This only widens who request_withdrawal() accepts; the
-- app decides the fee (none for brands) and that only the account owner, not
-- a workspace member, may ask.
--
-- Safe to run more than once. Run after 0115.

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
  -- Creators withdraw earnings; brands / agencies take unused wallet money
  -- back to their bank (money locked in campaigns or collaborations is already
  -- off wallet_balance, so only the free balance can be withdrawn).
  if p.account_type::text not in ('creator', 'brand', 'agency') then raise exception 'wd_not_allowed_account'; end if;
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

revoke all on function public.request_withdrawal(uuid, numeric, numeric, numeric, integer) from public, anon, authenticated;
grant execute on function public.request_withdrawal(uuid, numeric, numeric, numeric, integer) to service_role;
