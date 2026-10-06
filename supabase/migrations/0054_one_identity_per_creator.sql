-- BrandGills — one creator identity = one account.
--
-- The same Instagram / YouTube / TikTok … handle must not be attachable to
-- more than one BrandGills account. Until now social_accounts was only
-- unique per (creator, platform), so one channel could sit behind several
-- accounts. This adds:
--   * a normalised handle_key (kept in sync by a trigger) with a unique index
--     per platform,
--   * a unique index on the platform's own account id (OAuth / YouTube
--     channel id), which cannot be faked by typing another spelling,
--   * ownership_verified — true when the creator proved they own the channel
--     (OAuth login, or the YouTube code-in-description check).
--
-- If duplicates already exist the unique indexes are skipped with a WARNING
-- instead of failing the migration: resolve them in Admin → Duplicate Accounts
-- (suspend / deactivate the extra accounts), then re-run the two
-- `create unique index` statements at the bottom.

alter table public.social_accounts add column if not exists handle_key text;
alter table public.social_accounts add column if not exists ownership_verified boolean not null default false;

-- "@Riya.Style", "https://www.instagram.com/riya.style/?hl=en" and
-- "riya.style" all become "riya.style". Websites are keyed by their host.
-- Keep in step with normalizeHandle() in apps/web/src/lib/identity.ts.
create or replace function public.normalize_social_handle(p_platform text, p_handle text)
returns text
language sql
immutable
as $$
  select nullif(
    case
      when p_platform = 'Website' then
        regexp_replace(
          regexp_replace(lower(trim(coalesce(p_handle, ''))), '^https?://(www\.)?', ''),
          '[/?#].*$', ''
        )
      else
        regexp_replace(
          regexp_replace(
            regexp_replace(
              regexp_replace(lower(trim(coalesce(p_handle, ''))), '^https?://(www\.|m\.)?', ''),
              '^[a-z0-9.-]+\.[a-z]{2,}/(in/|channel/|c/|user/|company/|add/)?', ''
            ),
            '[/?#].*$', ''
          ),
          '^@', ''
        )
    end,
    ''
  );
$$;

-- Facebook Pages are matched by page id (page names repeat between people),
-- everything else by normalised handle.
create or replace function public.social_accounts_set_handle_key()
returns trigger
language plpgsql
as $$
begin
  if new.platform = 'Facebook' then
    new.handle_key := null;
  else
    new.handle_key := public.normalize_social_handle(new.platform, new.handle);
  end if;
  return new;
end;
$$;

drop trigger if exists social_accounts_handle_key on public.social_accounts;
create trigger social_accounts_handle_key
  before insert or update of platform, handle on public.social_accounts
  for each row execute function public.social_accounts_set_handle_key();

-- Backfill (fires the trigger for every row).
update public.social_accounts set handle = handle;
update public.social_accounts set ownership_verified = true where platform_account_id is not null and not ownership_verified;

do $$
begin
  create unique index if not exists social_accounts_platform_handle_key
    on public.social_accounts (platform, handle_key)
    where handle_key is not null;
exception when unique_violation then
  raise warning 'social_accounts_platform_handle_key skipped: the same handle is on more than one account. Resolve them in Admin → Duplicate Accounts, then re-run the create unique index statement.';
end $$;

do $$
begin
  create unique index if not exists social_accounts_platform_account_id_key
    on public.social_accounts (platform, platform_account_id)
    where platform_account_id is not null;
exception when unique_violation then
  raise warning 'social_accounts_platform_account_id_key skipped: the same platform account is connected to more than one BrandGills account. Resolve them in Admin → Duplicate Accounts, then re-run the create unique index statement.';
end $$;
