-- Performance pass: indexes for foreign-key columns that data-fetch code
-- filters on but that were missing an index (found flat table scans on
-- creator_services/portfolio_items/agreements/chat_threads lookups).
create index creator_services_creator_idx on public.creator_services (creator_id);
create index portfolio_items_creator_idx on public.portfolio_items (creator_id);
create index agreements_collab_idx on public.agreements (collaboration_id);
create index chat_threads_collab_idx on public.chat_threads (collaboration_id);
