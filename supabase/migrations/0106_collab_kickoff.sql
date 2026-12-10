-- BrandGills: when a creator's delivery clock starts.
--
-- On-site visit / event campaigns: the creator confirms the visit day in the
-- deal's chat (one of the brand's campaign dates). Their "days to deliver"
-- are counted from that day.
-- Product campaigns: the brand marks the product as shipped (optional), and
-- the creator taps "Received"; the days to deliver are counted from then.
--
-- clock_started_at / due_at hold the result, so lists and reminders can read
-- one value. Safe to run more than once.

alter table public.collaborations
  add column if not exists visit_on date,
  add column if not exists visit_confirmed_at timestamptz,
  add column if not exists product_shipped_at timestamptz,
  add column if not exists product_tracking text,
  add column if not exists product_received_at timestamptz,
  add column if not exists clock_started_at timestamptz,
  add column if not exists due_at timestamptz;

alter table public.collaborations drop constraint if exists collaborations_product_tracking_len;
alter table public.collaborations add constraint collaborations_product_tracking_len check (product_tracking is null or char_length(product_tracking) <= 200);

create index if not exists collaborations_due_at_idx on public.collaborations (due_at) where due_at is not null;
