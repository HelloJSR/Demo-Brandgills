-- Portfolio items imported from a completed BrandGills collaboration
-- (Creator → Portfolio → Add → "From BrandGills"). The link is what shows the
-- "Verified on BrandGills" badge and stops the same collaboration being
-- added twice. Manually added items keep collaboration_id null.

alter table public.portfolio_items
  add column if not exists collaboration_id uuid references public.collaborations (id) on delete set null;

create unique index if not exists portfolio_items_creator_collab_uniq
  on public.portfolio_items (creator_id, collaboration_id)
  where collaboration_id is not null;
