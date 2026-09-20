-- Per-party "last read" timestamps on a chat thread, so a sent message's
-- tick state (sent / delivered / seen) can be derived by comparing its
-- created_at against the OTHER party's last-read time — no per-message
-- read tracking needed, just two columns on the thread.
alter table public.chat_threads
  add column if not exists brand_last_read_at timestamptz,
  add column if not exists creator_last_read_at timestamptz;
