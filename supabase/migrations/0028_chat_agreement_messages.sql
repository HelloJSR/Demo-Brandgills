-- A "Collaboration Agreement" chat card (like the existing offer card) that
-- deep-links to the specific agreement, replacing the old plain-text system
-- note posted when a brand sends an agreement.
alter table public.chat_messages
  add column if not exists agreement_id uuid references public.agreements (id) on delete set null;

alter table public.chat_messages drop constraint if exists chat_messages_type_check;
alter table public.chat_messages add constraint chat_messages_type_check
  check (type in ('text', 'offer', 'system', 'file', 'campaign_details', 'agreement'));
