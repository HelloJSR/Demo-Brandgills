-- Lets a chat message reference the message it's replying to (WhatsApp-style
-- quoted reply), and lets a message be soft-deleted by its own sender —
-- soft, not a hard delete, so a "reply to" quote never dangles: a deleted
-- message just renders as "This message was deleted" in place.
alter table public.chat_messages
  add column if not exists reply_to_id uuid references public.chat_messages (id) on delete set null,
  add column if not exists deleted_at timestamptz;

create index if not exists chat_messages_reply_to_idx on public.chat_messages (reply_to_id);
