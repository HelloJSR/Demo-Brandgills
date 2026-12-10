-- 0104: drag-and-drop email builder (Brand → AI Content Studio → Emails → editor).
-- design  the builder's own data (blocks, global styles, subject, preview text), so a
--         template opens again exactly as it was built
-- html    the finished email, ready to send
-- The plain-text "body" stays filled (from the design), so campaigns and automations
-- that read it keep working. Run in the Supabase SQL editor after 0068 / 0102.
-- Safe to run more than once.

alter table public.email_templates add column if not exists design jsonb;
alter table public.email_templates add column if not exists html text;
