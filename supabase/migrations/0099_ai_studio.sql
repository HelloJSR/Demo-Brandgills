-- 0099: AI Studio (Brand panel → AI Content Studio).
-- 1. Brand voice: how the brand sounds, who it talks to and words to avoid. The AI
--    uses it in every caption, post, ad and email it writes for that brand.
-- 2. Library delete: a brand can remove a creation from its AI Library. The row stays
--    (it still counts towards the month's AI uses and the admin usage reports); it is
--    only hidden from the brand's Library.
-- Run in the Supabase SQL editor. Safe to run more than once.

alter table public.brand_profiles add column if not exists ai_voice jsonb;

alter table public.ai_usage_logs add column if not exists hidden_at timestamptz;
