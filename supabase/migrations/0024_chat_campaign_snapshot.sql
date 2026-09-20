-- A "Share Campaign Details" chat message: the brief's key terms (budget,
-- platforms, tier, deliverables, deadline) snapshotted into the message
-- itself and rendered as a table, rather than a link the other party has
-- to go click through to see the same thing.
alter table public.chat_messages
  add column if not exists campaign_snapshot jsonb;

alter table public.chat_messages drop constraint if exists chat_messages_type_check;
alter table public.chat_messages add constraint chat_messages_type_check
  check (type in ('text', 'offer', 'system', 'file', 'campaign_details'));
