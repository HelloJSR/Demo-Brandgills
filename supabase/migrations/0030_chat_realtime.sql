-- Live chat: new messages and read-receipt updates now push to the other
-- party instead of only appearing on next page load. Realtime broadcasts
-- respect each table's existing RLS ("thread participants manage" /
-- "collaboration participants" policies already scope every row to the
-- two people on that thread), so no new policy is needed — just adding
-- the tables to the publication Supabase's realtime service listens on.
alter publication supabase_realtime add table public.chat_messages;
alter publication supabase_realtime add table public.chat_threads;
