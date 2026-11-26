-- 0097: an approved on-site client can be marked expired.
-- Sales → Report On-site Sale goes to the admin for review (pending). Once the
-- admin approves it, the client shows in the sales member's My Clients. If the
-- client later stops (e.g. never buys the plan), Admin → Sales Team & Referrals
-- → Referral Sales → "Expire client" sets expired_at: the client shows as
-- Expired in My Clients, its recurring months stop, and its commission that
-- isn't paid yet is cancelled. Paid commission stays as it was.
-- Run in the Supabase SQL editor (any time after 0083).

alter table public.referral_sales add column if not exists expired_at timestamptz;
