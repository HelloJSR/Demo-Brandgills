-- BrandGills — Admin Portal (proposal §4.18, plus the admin-side duties of
-- §4.1, 4.3, 4.10, 4.11, 4.12, 4.14, 4.15, 4.17 and 4.22).
--
-- Adds the configuration + back-office tables the admin console manages:
--   * platform_settings    — commission, credit costs, payout rules, AI and
--                            notification configuration (one jsonb row)
--   * credit_packages      — replaces the hard-coded CREDIT_PACKAGES list
--   * membership_plans     — admin-defined plans users can subscribe to
--   * announcements        — platform-wide notices / maintenance / promos
--   * cms_entries          — static pages (terms, privacy…), FAQs, blog posts
--   * support_tickets (+ support_messages) — central support desk
--   * referral_sales, sales_targets — sales team referrals & commissions
--   * ai_usage_logs        — per-call AI usage, for monitoring/limits
-- and hardens two existing RLS gaps (see "Privileged column guards").

-- ---------------------------------------------------------------------------
-- Profiles: admin-managed account fields
-- ---------------------------------------------------------------------------
alter table public.profiles
  add column if not exists status_reason text,
  add column if not exists membership_expires_at timestamptz,
  add column if not exists referral_code text unique,
  add column if not exists referred_by uuid references public.profiles (id) on delete set null,
  add column if not exists sales_commission_pct numeric(5, 2);

create index if not exists profiles_referred_by_idx on public.profiles (referred_by);

alter table public.creator_profiles
  add column if not exists featured boolean not null default false;

-- Platform commission held back at payout, stored on the payout row itself
-- so revenue reports don't have to re-derive it from a percentage that an
-- admin may have changed since.
alter table public.wallet_transactions
  add column if not exists platform_fee numeric(12, 2);

-- What a credit top-up cost, so credit sales show up in revenue reports.
alter table public.credit_transactions
  add column if not exists price_inr numeric(12, 2);

-- Richer audit trail: what kind of record an action touched, plus any
-- structured detail (old/new values, amounts…).
alter table public.admin_audit_log
  add column if not exists entity_type text,
  add column if not exists entity_id text,
  add column if not exists metadata jsonb not null default '{}'::jsonb;
create index if not exists admin_audit_log_created_idx on public.admin_audit_log (created_at desc);
create index if not exists admin_audit_log_target_idx on public.admin_audit_log (target_user_id, created_at desc);

-- ---------------------------------------------------------------------------
-- Privileged column guards
--
-- "profiles: update own" only pinned account_type/status, so a signed-in
-- user could PATCH their own wallet_balance/credits straight through the
-- public API. Same for creator_profiles.verified (the Verified badge).
-- These triggers block those columns for direct end-user writes while still
-- allowing: admins, the service-role client, and SECURITY DEFINER functions
-- (e.g. apply_wallet_transaction), which run as the function owner rather
-- than as `authenticated`.
-- ---------------------------------------------------------------------------
create or replace function public.guard_profile_privileged_columns()
returns trigger
language plpgsql
as $$
begin
  if current_user in ('authenticated', 'anon') and not public.is_admin() then
    if new.wallet_balance is distinct from old.wallet_balance
      or new.credits is distinct from old.credits
      or new.membership_plan is distinct from old.membership_plan
      or new.membership_expires_at is distinct from old.membership_expires_at
      or new.status_reason is distinct from old.status_reason
      or new.referral_code is distinct from old.referral_code
      or new.referred_by is distinct from old.referred_by
      or new.sales_commission_pct is distinct from old.sales_commission_pct
    then
      raise exception 'These account fields can only be changed by BrandGills.';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists profiles_guard_privileged on public.profiles;
create trigger profiles_guard_privileged
  before update on public.profiles
  for each row
  execute function public.guard_profile_privileged_columns();

create or replace function public.guard_creator_profile_privileged_columns()
returns trigger
language plpgsql
as $$
begin
  if current_user in ('authenticated', 'anon') and not public.is_admin() then
    if new.verified is distinct from old.verified
      or new.featured is distinct from old.featured
      or (new.verification_status is distinct from old.verification_status and new.verification_status <> 'pending')
    then
      raise exception 'Verification and featured status can only be changed by BrandGills.';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists creator_profiles_guard_privileged on public.creator_profiles;
create trigger creator_profiles_guard_privileged
  before update on public.creator_profiles
  for each row
  execute function public.guard_creator_profile_privileged_columns();

-- Referral capture at signup: /register?ref=CODE passes referral_code in the
-- auth metadata; resolve it to the sales member who owns it.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = public
as $$
declare
  referrer uuid;
begin
  if nullif(new.raw_user_meta_data ->> 'referral_code', '') is not null then
    select id into referrer
    from public.profiles
    where referral_code = upper(new.raw_user_meta_data ->> 'referral_code')
      and account_type = 'sales';
  end if;

  insert into public.profiles (id, account_type, full_name, business_name, username, mobile, category, referred_by)
  values (
    new.id,
    coalesce((new.raw_user_meta_data ->> 'account_type')::account_type, 'creator'),
    new.raw_user_meta_data ->> 'full_name',
    new.raw_user_meta_data ->> 'business_name',
    new.raw_user_meta_data ->> 'username',
    new.raw_user_meta_data ->> 'mobile',
    new.raw_user_meta_data ->> 'category',
    referrer
  );
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Platform settings — a single jsonb row. Defaults live in app code
-- (lib/platform-settings.ts) and are merged over whatever is stored, so a
-- missing key never breaks anything. No secrets are stored here — API keys
-- stay in environment variables.
-- ---------------------------------------------------------------------------
create table public.platform_settings (
  id boolean primary key default true check (id),
  settings jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles (id) on delete set null
);
insert into public.platform_settings (id) values (true) on conflict (id) do nothing;

alter table public.platform_settings enable row level security;
create policy "platform_settings: signed-in users read" on public.platform_settings
  for select
  using (auth.role() = 'authenticated');
create policy "platform_settings: admins write" on public.platform_settings
  for all
  using (public.is_admin())
  with check (public.is_admin());

-- ---------------------------------------------------------------------------
-- Credit packages (seeded from the previous hard-coded list)
-- ---------------------------------------------------------------------------
create table public.credit_packages (
  id text primary key,
  label text not null,
  credits integer not null check (credits > 0),
  price_inr numeric(12, 2) not null check (price_inr >= 0),
  tag text check (tag in ('popular', 'best_value', 'max_savings')),
  active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

insert into public.credit_packages (id, label, credits, price_inr, tag, sort_order) values
  ('starter', 'Starter Pack', 50, 499, null, 1),
  ('growth', 'Growth Pack', 120, 999, 'popular', 2),
  ('pro', 'Pro Pack', 300, 2199, 'best_value', 3),
  ('agency', 'Agency Pack', 600, 3999, 'max_savings', 4)
on conflict (id) do nothing;

alter table public.credit_packages enable row level security;
create policy "credit_packages: signed-in users read active" on public.credit_packages
  for select
  using (active or public.is_admin());
create policy "credit_packages: admins write" on public.credit_packages
  for all
  using (public.is_admin())
  with check (public.is_admin());

-- ---------------------------------------------------------------------------
-- Membership plans
-- ---------------------------------------------------------------------------
create table public.membership_plans (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  audience text not null default 'all' check (audience in ('creator', 'brand', 'all')),
  price_inr numeric(12, 2) not null default 0 check (price_inr >= 0),
  duration_days integer not null default 30 check (duration_days > 0),
  credits_included integer not null default 0 check (credits_included >= 0),
  ai_monthly_limit integer,
  features text[] not null default '{}',
  active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger membership_plans_set_updated_at
  before update on public.membership_plans
  for each row
  execute function public.set_updated_at();

alter table public.membership_plans enable row level security;
create policy "membership_plans: signed-in users read active" on public.membership_plans
  for select
  using (active or public.is_admin());
create policy "membership_plans: admins write" on public.membership_plans
  for all
  using (public.is_admin())
  with check (public.is_admin());

-- Every membership activation/renewal — the history behind
-- profiles.membership_plan, used for revenue and renewal reporting.
create table public.membership_subscriptions (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles (id) on delete cascade,
  plan_id uuid references public.membership_plans (id) on delete set null,
  plan_name text not null,
  price_inr numeric(12, 2) not null default 0,
  starts_at timestamptz not null default now(),
  expires_at timestamptz not null,
  source text not null default 'self' check (source in ('self', 'admin')),
  created_at timestamptz not null default now()
);
create index membership_subscriptions_profile_idx on public.membership_subscriptions (profile_id, created_at desc);
create index membership_subscriptions_created_idx on public.membership_subscriptions (created_at desc);

alter table public.membership_subscriptions enable row level security;
create policy "membership_subscriptions: owner reads own" on public.membership_subscriptions
  for select
  using (auth.uid() = profile_id or public.is_admin());
create policy "membership_subscriptions: admins write" on public.membership_subscriptions
  for all
  using (public.is_admin())
  with check (public.is_admin());

-- ---------------------------------------------------------------------------
-- Announcements (maintenance notices, feature releases, promotions)
-- ---------------------------------------------------------------------------
create table public.announcements (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  body text not null,
  kind text not null default 'announcement' check (kind in ('announcement', 'maintenance', 'feature', 'promotion')),
  audience text[] not null default '{}', -- empty = everyone
  active boolean not null default true,
  starts_at timestamptz not null default now(),
  ends_at timestamptz,
  notified_at timestamptz,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
create index announcements_active_idx on public.announcements (active, starts_at desc);

alter table public.announcements enable row level security;
create policy "announcements: audience reads live ones" on public.announcements
  for select
  using (
    public.is_admin()
    or (
      active
      and starts_at <= now()
      and (ends_at is null or ends_at > now())
      and (
        cardinality(audience) = 0
        or (select account_type::text from public.profiles where id = auth.uid()) = any (audience)
      )
    )
  );
create policy "announcements: admins write" on public.announcements
  for all
  using (public.is_admin())
  with check (public.is_admin());

-- ---------------------------------------------------------------------------
-- CMS — static pages, FAQs and blog posts. Published entries are public
-- (they render on the public /p, /faq and /blog routes).
-- ---------------------------------------------------------------------------
create table public.cms_entries (
  id uuid primary key default gen_random_uuid(),
  type text not null check (type in ('page', 'faq', 'blog')),
  slug text not null,
  title text not null,
  excerpt text,
  body text not null default '',
  image_url text,
  sort_order integer not null default 0,
  published boolean not null default false,
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (type, slug)
);

create trigger cms_entries_set_updated_at
  before update on public.cms_entries
  for each row
  execute function public.set_updated_at();

insert into public.cms_entries (type, slug, title, body, published, published_at) values
  ('page', 'terms', 'Terms of Service', 'Terms of Service content goes here. Edit this page from Admin → Content.', false, null),
  ('page', 'privacy', 'Privacy Policy', 'Privacy Policy content goes here. Edit this page from Admin → Content.', false, null)
on conflict (type, slug) do nothing;

alter table public.cms_entries enable row level security;
create policy "cms_entries: anyone reads published" on public.cms_entries
  for select
  using (published or public.is_admin());
create policy "cms_entries: admins write" on public.cms_entries
  for all
  using (public.is_admin())
  with check (public.is_admin());

-- ---------------------------------------------------------------------------
-- Support desk
-- ---------------------------------------------------------------------------
create table public.support_tickets (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles (id) on delete cascade,
  subject text not null,
  category text not null default 'other'
    check (category in ('account', 'payment', 'campaign', 'collaboration', 'dispute', 'technical', 'feedback', 'other')),
  priority text not null default 'normal' check (priority in ('low', 'normal', 'high', 'urgent')),
  status text not null default 'open' check (status in ('open', 'in_progress', 'resolved', 'closed')),
  collaboration_id uuid references public.collaborations (id) on delete set null,
  assigned_to uuid references public.profiles (id) on delete set null,
  last_reply_by_staff boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index support_tickets_profile_idx on public.support_tickets (profile_id, created_at desc);
create index support_tickets_status_idx on public.support_tickets (status, updated_at desc);

create trigger support_tickets_set_updated_at
  before update on public.support_tickets
  for each row
  execute function public.set_updated_at();

create table public.support_messages (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references public.support_tickets (id) on delete cascade,
  sender_id uuid references public.profiles (id) on delete set null,
  is_staff boolean not null default false,
  body text not null,
  created_at timestamptz not null default now()
);
create index support_messages_ticket_idx on public.support_messages (ticket_id, created_at);

alter table public.support_tickets enable row level security;
alter table public.support_messages enable row level security;

create policy "support_tickets: owner reads own" on public.support_tickets
  for select
  using (auth.uid() = profile_id or public.is_admin());
create policy "support_tickets: owner opens own" on public.support_tickets
  for insert
  with check (auth.uid() = profile_id and status = 'open' and assigned_to is null);
create policy "support_tickets: admins manage" on public.support_tickets
  for update
  using (public.is_admin())
  with check (public.is_admin());

create policy "support_messages: ticket owner + admin read" on public.support_messages
  for select
  using (
    public.is_admin()
    or exists (select 1 from public.support_tickets t where t.id = ticket_id and t.profile_id = auth.uid())
  );
-- Keeps the ticket's "who spoke last" flag and timestamp in step with its
-- messages; a user replying to a resolved ticket reopens it. Security
-- definer because ticket owners can't update their ticket row directly.
create or replace function public.handle_support_message()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  update public.support_tickets
  set last_reply_by_staff = new.is_staff,
      updated_at = now(),
      status = case when not new.is_staff and status = 'resolved' then 'open' else status end
  where id = new.ticket_id;
  return new;
end;
$$;

create trigger support_messages_after_insert
  after insert on public.support_messages
  for each row
  execute function public.handle_support_message();

create policy "support_messages: ticket owner replies" on public.support_messages
  for insert
  with check (
    (sender_id = auth.uid() and is_staff = false
      and exists (select 1 from public.support_tickets t where t.id = ticket_id and t.profile_id = auth.uid() and t.status <> 'closed'))
    or public.is_admin()
  );

-- ---------------------------------------------------------------------------
-- Sales team: referral sales & commissions (§4.22)
-- ---------------------------------------------------------------------------
create table public.referral_sales (
  id uuid primary key default gen_random_uuid(),
  sales_id uuid not null references public.profiles (id) on delete cascade,
  customer_id uuid references public.profiles (id) on delete set null,
  customer_name text,
  source text not null default 'platform' check (source in ('platform', 'onsite')),
  item_type text not null check (item_type in ('creator_membership', 'brand_membership', 'onsite_service', 'other')),
  item_label text not null,
  sale_amount numeric(12, 2) not null check (sale_amount >= 0),
  commission_pct numeric(5, 2) not null default 0,
  commission_amount numeric(12, 2) not null default 0,
  status text not null default 'pending' check (status in ('pending', 'approved', 'paid', 'rejected', 'cancelled')),
  note text,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  approved_at timestamptz,
  paid_at timestamptz
);
create index referral_sales_sales_idx on public.referral_sales (sales_id, created_at desc);
create index referral_sales_status_idx on public.referral_sales (status);

create table public.sales_targets (
  id uuid primary key default gen_random_uuid(),
  sales_id uuid not null references public.profiles (id) on delete cascade,
  period_start date not null, -- first day of the month
  target_amount numeric(12, 2) not null check (target_amount >= 0),
  created_at timestamptz not null default now(),
  unique (sales_id, period_start)
);

alter table public.referral_sales enable row level security;
alter table public.sales_targets enable row level security;
create policy "referral_sales: owner reads own" on public.referral_sales
  for select
  using (auth.uid() = sales_id or public.is_admin());
create policy "referral_sales: admins write" on public.referral_sales
  for all
  using (public.is_admin())
  with check (public.is_admin());
create policy "sales_targets: owner reads own" on public.sales_targets
  for select
  using (auth.uid() = sales_id or public.is_admin());
create policy "sales_targets: admins write" on public.sales_targets
  for all
  using (public.is_admin())
  with check (public.is_admin());

-- ---------------------------------------------------------------------------
-- AI usage log (§4.12 / §4.18 "Monitor AI usage"). Written server-side by the
-- AI Content Studio once a provider is connected.
-- ---------------------------------------------------------------------------
create table public.ai_usage_logs (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles (id) on delete cascade,
  tool text not null,
  provider text,
  model text,
  credits_used integer not null default 0,
  tokens_used integer,
  status text not null default 'success' check (status in ('success', 'failed')),
  created_at timestamptz not null default now()
);
create index ai_usage_logs_profile_idx on public.ai_usage_logs (profile_id, created_at desc);
create index ai_usage_logs_created_idx on public.ai_usage_logs (created_at desc);

alter table public.ai_usage_logs enable row level security;
create policy "ai_usage_logs: owner reads own" on public.ai_usage_logs
  for select
  using (auth.uid() = profile_id or public.is_admin());
create policy "ai_usage_logs: admins write" on public.ai_usage_logs
  for all
  using (public.is_admin())
  with check (public.is_admin());
