-- BrandGills: tags on WhatsApp message templates (AI Content Studio -> Messaging). Paste this whole file into the Supabase SQL Editor and press Run.
-- It is migration 0103 and needs the WhatsApp tables (0065 + 0066 / WHATSAPP_RUN_ONCE.sql) first. Safe to run more than once. Delete this file afterwards.

-- 0103: tags on WhatsApp message templates (Brand → AI Content Studio → Messaging).
-- Brands tag their templates ("Offers", "Festive", "Follow-up") to filter and group
-- them. The templates are the WhatsApp suite's (0065 / 0066), so a template made in
-- the studio is also there for WhatsApp campaigns and the inbox.
-- Run in the Supabase SQL editor after 0066. Safe to run more than once.

alter table public.wa_templates add column if not exists tags text[] not null default '{}';
create index if not exists wa_templates_tags_idx on public.wa_templates using gin (tags);
