-- BrandGills — store OAuth tokens for platform-connected social accounts
-- (Meta/Instagram today; same columns work for future providers).

alter table public.social_accounts add column access_token text;
alter table public.social_accounts add column token_expires_at timestamptz;
alter table public.social_accounts add column platform_account_id text;

comment on column public.social_accounts.access_token is
  'Provider access/page token. Readable only by the owning creator and admins via existing RLS — consider moving to a more restricted table before scaling this beyond a handful of providers.';
