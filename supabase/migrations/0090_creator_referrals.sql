-- BrandGills — Creator Refer & Earn tracking.
--
-- Each creator shares app.brandgills.ai/r/<their code>. Opening it is a click
-- (creator_referral_clicks) and remembers the code on that device; a creator
-- account made from it is a referral (creator_referrals). The reward
-- (Admin → Platform Settings → Refer & Earn) is given when the friend joins
-- or on the friend's first paid membership. Credits are added straight away;
-- money and free membership days wait for the admin to mark them given.
--
-- A creator's code lives in profiles.referral_code (made the first time they
-- open Refer & Earn). Sales codes use the same column; creators and sales
-- members are told apart by account_type.
--
-- Independent of 0087–0089.

create table if not exists public.creator_referral_clicks (
  id uuid primary key default gen_random_uuid(),
  referrer_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now()
);
create index if not exists creator_referral_clicks_referrer on public.creator_referral_clicks (referrer_id, created_at desc);
create index if not exists creator_referral_clicks_time on public.creator_referral_clicks (created_at desc);

create table if not exists public.creator_referrals (
  id uuid primary key default gen_random_uuid(),
  referrer_id uuid not null references public.profiles (id) on delete cascade,
  -- One referrer per new account.
  referred_id uuid not null unique references public.profiles (id) on delete cascade,
  -- joined: waiting for the friend's first paid plan · pending: reward due, admin gives it · rewarded: done · capped: over the creator's limit
  status text not null default 'joined' check (status in ('joined', 'pending', 'rewarded', 'capped')),
  reward_type text check (reward_type in ('credits', 'cash', 'days')),
  reward_value numeric(12, 2),
  created_at timestamptz not null default now(),
  rewarded_at timestamptz
);
create index if not exists creator_referrals_referrer on public.creator_referrals (referrer_id, created_at desc);
create index if not exists creator_referrals_time on public.creator_referrals (created_at desc);

alter table public.creator_referral_clicks enable row level security;
alter table public.creator_referrals enable row level security;

drop policy if exists "creator_referral_clicks: own or admin" on public.creator_referral_clicks;
create policy "creator_referral_clicks: own or admin" on public.creator_referral_clicks
  for select using (auth.uid() = referrer_id or public.is_admin());

drop policy if exists "creator_referrals: own or admin reads" on public.creator_referrals;
create policy "creator_referrals: own or admin reads" on public.creator_referrals
  for select using (auth.uid() = referrer_id or public.is_admin());

drop policy if exists "creator_referrals: admin writes" on public.creator_referrals;
create policy "creator_referrals: admin writes" on public.creator_referrals
  for all using (public.is_admin()) with check (public.is_admin());
