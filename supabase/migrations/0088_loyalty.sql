-- BrandGills — Loyalty, Coupons & Wallet card for brands with stores.
--
-- Members collect points and/or stamps at the brand's stores, get rewards and
-- coupon codes, and keep a digital card on their phone. Staff check codes and
-- add purchases on the counter screen.
--
--   loyalty_programs      one row per brand: earning rules, levels, stamp card, card design
--   loyalty_rewards       what members can get with their points
--   loyalty_members       one row per member mobile per brand
--   loyalty_ledger        every points / stamps change (purchase, bonus, reward, adjustment)
--   loyalty_coupons       coupons the brand created
--   loyalty_coupon_codes  one code per member for "own code" coupons
--   loyalty_redemptions   every coupon used at the counter (shared or own code)
--   loyalty_staff         counter staff and their PIN (stored hashed)
--   loyalty_card_updates  messages sent to members' wallet cards
--
-- Stores are the brand's WiFi Marketing outlets (wifi_outlets, migration 0087).
-- Brand teams read and write their own rows (acts_for, migration 0051).
--
-- Run after 0087_wifi_marketing.sql.

create table if not exists public.loyalty_programs (
  brand_id uuid primary key references public.profiles (id) on delete cascade,
  active boolean not null default true,
  mode text not null default 'both' check (mode in ('points', 'stamps', 'both')),
  per_aed numeric(6,2) not null default 1 check (per_aed >= 0),
  visit_bonus int not null default 10 check (visit_bonus >= 0),
  signup_bonus int not null default 25 check (signup_bonus >= 0),
  birthday_bonus int not null default 50 check (birthday_bonus >= 0),
  expiry_months int not null default 12 check (expiry_months between 0 and 60),
  tiers jsonb not null default '[{"name":"Silver","min":0,"mult":1},{"name":"Gold","min":500,"mult":1.25},{"name":"Platinum","min":1500,"mult":1.5}]'::jsonb,
  stamps_need int not null default 10 check (stamps_need between 3 and 20),
  stamps_reward text not null default 'Free coffee',
  stamp_rule text not null default 'visit' check (stamp_rule in ('visit', 'bill')),
  stamp_min_bill numeric(10,2) not null default 15,
  card jsonb not null default '{"title":"Rewards card","color":"#111111","accent":"#d9a856","show":"points","strip":"gold"}'::jsonb,
  updated_at timestamptz not null default now()
);

create table if not exists public.loyalty_rewards (
  id uuid primary key default gen_random_uuid(),
  brand_id uuid not null references public.profiles (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  points int not null check (points > 0),
  icon text not null default 'gift',
  cost numeric(10,2) not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create index if not exists loyalty_rewards_brand on public.loyalty_rewards (brand_id);

create table if not exists public.loyalty_members (
  id uuid primary key default gen_random_uuid(),
  brand_id uuid not null references public.profiles (id) on delete cascade,
  -- Digits only, with country code (E.164 without the +). Same as wifi_guests.mobile.
  mobile text not null check (mobile ~ '^[1-9][0-9]{7,14}$'),
  name text,
  birthday text check (birthday is null or birthday ~ '^[0-3][0-9]/[01][0-9]$'),
  points int not null default 0 check (points >= 0),
  lifetime_points int not null default 0,
  stamps int not null default 0 check (stamps >= 0),
  visits int not null default 0,
  spend numeric(12,2) not null default 0,
  rewards_taken int not null default 0,
  wallet text check (wallet in ('apple', 'google')),
  home_outlet_id uuid references public.wifi_outlets (id) on delete set null,
  joined_at timestamptz not null default now(),
  last_visit_at timestamptz,
  comeback_sent_at timestamptz,
  unique (brand_id, mobile)
);
create index if not exists loyalty_members_brand_last on public.loyalty_members (brand_id, last_visit_at desc);

create table if not exists public.loyalty_ledger (
  id uuid primary key default gen_random_uuid(),
  brand_id uuid not null references public.profiles (id) on delete cascade,
  member_id uuid not null references public.loyalty_members (id) on delete cascade,
  kind text not null check (kind in ('signup', 'purchase', 'visit', 'birthday', 'reward', 'stamp', 'stamp_reward', 'adjust', 'expire')),
  points int not null default 0,
  stamps int not null default 0,
  bill numeric(12,2),
  note text,
  outlet_id uuid references public.wifi_outlets (id) on delete set null,
  staff_name text,
  created_at timestamptz not null default now()
);
create index if not exists loyalty_ledger_member on public.loyalty_ledger (member_id, created_at desc);
create index if not exists loyalty_ledger_brand on public.loyalty_ledger (brand_id, created_at desc);

create table if not exists public.loyalty_coupons (
  id uuid primary key default gen_random_uuid(),
  brand_id uuid not null references public.profiles (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  type text not null check (type in ('percent', 'amount', 'product', 'visit')),
  value numeric(10,2) not null default 0,
  product text,
  product_cost numeric(10,2) not null default 0,
  min_spend numeric(10,2) not null default 0,
  starts_on date not null,
  ends_on date not null,
  per_customer int not null default 1 check (per_customer >= 1),
  total_limit int not null default 100 check (total_limit >= 1),
  -- Empty = every store.
  outlet_ids uuid[] not null default '{}',
  mode text not null default 'unique' check (mode in ('unique', 'shared')),
  shared_code text check (shared_code is null or shared_code ~ '^[A-Z0-9]{4,14}$'),
  target text not null default 'everyone',
  status text not null default 'on' check (status in ('on', 'paused')),
  created_at timestamptz not null default now(),
  check (ends_on >= starts_on)
);
create index if not exists loyalty_coupons_brand on public.loyalty_coupons (brand_id, created_at desc);
create unique index if not exists loyalty_coupons_shared_code on public.loyalty_coupons (brand_id, shared_code) where shared_code is not null;

create table if not exists public.loyalty_coupon_codes (
  id uuid primary key default gen_random_uuid(),
  brand_id uuid not null references public.profiles (id) on delete cascade,
  coupon_id uuid not null references public.loyalty_coupons (id) on delete cascade,
  code text not null check (code ~ '^[A-Z0-9]{2,6}-[A-Z0-9]{4}$'),
  member_id uuid references public.loyalty_members (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (brand_id, code)
);
create index if not exists loyalty_coupon_codes_coupon on public.loyalty_coupon_codes (coupon_id);
create index if not exists loyalty_coupon_codes_member on public.loyalty_coupon_codes (member_id);

create table if not exists public.loyalty_redemptions (
  id uuid primary key default gen_random_uuid(),
  brand_id uuid not null references public.profiles (id) on delete cascade,
  coupon_id uuid not null references public.loyalty_coupons (id) on delete cascade,
  code_id uuid references public.loyalty_coupon_codes (id) on delete cascade,
  member_id uuid references public.loyalty_members (id) on delete set null,
  outlet_id uuid references public.wifi_outlets (id) on delete set null,
  bill numeric(12,2) not null default 0,
  discount numeric(12,2) not null default 0,
  staff_name text,
  created_at timestamptz not null default now()
);
-- An own code can only ever be used once, even if two tills scan it at the same moment.
create unique index if not exists loyalty_redemptions_one_per_code on public.loyalty_redemptions (code_id) where code_id is not null;
create index if not exists loyalty_redemptions_coupon on public.loyalty_redemptions (coupon_id);
create index if not exists loyalty_redemptions_brand on public.loyalty_redemptions (brand_id, created_at desc);

create table if not exists public.loyalty_staff (
  id uuid primary key default gen_random_uuid(),
  brand_id uuid not null references public.profiles (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 40),
  -- scrypt hash of the 4-digit PIN, never the PIN itself.
  pin_hash text not null,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create index if not exists loyalty_staff_brand on public.loyalty_staff (brand_id);

create table if not exists public.loyalty_card_updates (
  id uuid primary key default gen_random_uuid(),
  brand_id uuid not null references public.profiles (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 60),
  body text not null check (char_length(body) between 1 and 200),
  audience text not null,
  recipients int not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists loyalty_card_updates_brand on public.loyalty_card_updates (brand_id, created_at desc);

-- ---------------------------------------------------------------------------
-- Row level security: the brand's team reads, editors and above write, admins
-- see everything. WiFi logins add members and visit points with the service role.
-- ---------------------------------------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array['loyalty_programs', 'loyalty_rewards', 'loyalty_members', 'loyalty_ledger', 'loyalty_coupons', 'loyalty_coupon_codes', 'loyalty_redemptions', 'loyalty_staff', 'loyalty_card_updates']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists %I on public.%I', t || ': team reads', t);
    execute format('drop policy if exists %I on public.%I', t || ': editors write', t);
    execute format(
      'create policy %I on public.%I for select using (public.acts_for(brand_id) or public.is_admin())',
      t || ': team reads', t
    );
    execute format(
      'create policy %I on public.%I for all using (public.acts_for(brand_id, ''editor'') or public.is_admin()) with check (public.acts_for(brand_id, ''editor'') or public.is_admin())',
      t || ': editors write', t
    );
  end loop;
end;
$$;
