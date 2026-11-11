-- Admin → Agreement Templates: every agreement keeps the layout (sections,
-- heading, footer) it was sent with, so later template changes never alter an
-- agreement that was already sent or signed. Safe to run more than once.
alter table public.agreements
  add column if not exists template jsonb;
