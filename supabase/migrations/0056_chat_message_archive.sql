-- BrandGills — keep a copy of deleted chat messages for admin review.
--
-- When a user deletes a chat message, the row in chat_messages is blanked
-- (body / file / offer set to null) so the other party no longer sees it.
-- Admins still need to be able to review the full deal conversation, so the
-- original content is copied here first. RLS is on with NO policies: only the
-- server (service role) reads and writes it, and the admin Deal Chats page is
-- the only place it is shown.

create table if not exists public.chat_message_archive (
  message_id uuid primary key,
  thread_id uuid not null references public.chat_threads (id) on delete cascade,
  sender_id uuid references public.profiles (id) on delete set null,
  type text not null,
  body text,
  file jsonb,
  offer jsonb,
  original_created_at timestamptz not null,
  deleted_at timestamptz not null default now()
);
create index if not exists chat_message_archive_thread_idx on public.chat_message_archive (thread_id);

alter table public.chat_message_archive enable row level security;
