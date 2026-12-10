-- BrandGills: tags on email templates (AI Content Studio -> Emails). Paste this whole file into the Supabase SQL Editor and press Run.
-- It is migration 0102 and needs the Email Marketing tables (0068 / EMAIL_RUN_ONCE.sql) first. Safe to run more than once. Delete this file afterwards.

-- 0102: tags on email templates (Brand → AI Content Studio → Emails).
-- Brands tag their templates ("Diwali", "Welcome", "Offers") to filter and group
-- them. The templates themselves are the Email Marketing suite's (0068), so a
-- template made in the studio is also there for campaigns and automations.
-- Run in the Supabase SQL editor after 0068. Safe to run more than once.

alter table public.email_templates add column if not exists tags text[] not null default '{}';
create index if not exists email_templates_tags_idx on public.email_templates using gin (tags);
