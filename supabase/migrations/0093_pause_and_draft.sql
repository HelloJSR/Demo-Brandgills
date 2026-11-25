-- 0093: pause a campaign, and keep a membership plan as a draft.
-- Run in the Supabase SQL editor (any time after 0061).

-- Brand → campaign "Pause": hidden from creators and closed to new
-- applications until the brand resumes it. paused_from remembers the status
-- it goes back to.
alter type public.campaign_status add value if not exists 'paused';
alter table public.campaigns add column if not exists paused_from text;

-- Admin → Memberships "Draft": a plan that is still being prepared. Drafts are
-- also inactive, so users never see them.
alter table public.membership_plans add column if not exists draft boolean not null default false;
