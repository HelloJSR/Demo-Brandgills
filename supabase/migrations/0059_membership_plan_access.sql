-- BrandGills — per-plan feature access and credit prices.
--
-- Each membership plan can override the platform-wide Access Control for any
-- screen or action: open it free, charge a different number of credits, or turn
-- it off for that plan's members. Stored as JSON so an admin can change it at
-- any time without a code change:
--
--   { "creator.ai_studio": { "mode": "free", "credits": 0 },
--     "brand.invite":      { "mode": "credits", "credits": 5 } }
--
-- A feature that isn't listed follows the platform-wide setting (Admin → Access
-- Control). Users with no active plan always follow the platform-wide setting.
-- Safe to run more than once.

alter table public.membership_plans
  add column if not exists access jsonb not null default '{}'::jsonb;
