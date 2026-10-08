-- Snapchat "Verify & connect" (Snap Login Kit). Snapchat's login gives a
-- display name and a stable account id, not the @username — so a verified
-- Snapchat account is kept unique by its platform_account_id (unique index
-- from 0054), and its display name must not take part in the handle
-- uniqueness (two creators can both be called "Riya"). Self-reported Snapchat
-- handles typed by hand are still unique as before.

create or replace function public.social_accounts_set_handle_key()
returns trigger
language plpgsql
as $$
begin
  if new.platform = 'Facebook' or (new.platform = 'Snapchat' and new.platform_account_id is not null) then
    new.handle_key := null;
  else
    new.handle_key := public.normalize_social_handle(new.platform, new.handle);
  end if;
  return new;
end;
$$;

update public.social_accounts
  set handle_key = null
  where platform = 'Snapchat' and platform_account_id is not null;
