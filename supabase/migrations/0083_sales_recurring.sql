-- Recurring on-site sales (Sales → Report On-site Sale → "Recurring monthly").
-- The first sale row has recurring = true. Each month after it, the daily job
-- (lib/sales-recurring.ts) adds a pending "recurring month N" row linked back
-- to it, so the member earns the recurring commission % again; the admin
-- approves each month once the client has paid, and rejecting a month ends it.

alter table public.referral_sales
  add column if not exists recurring boolean not null default false,
  add column if not exists recurring_parent_id uuid references public.referral_sales (id) on delete cascade,
  add column if not exists recurring_month integer;

-- One row per parent and month, so the job can run any number of times.
create unique index if not exists referral_sales_recurring_month_uniq
  on public.referral_sales (recurring_parent_id, recurring_month)
  where recurring_parent_id is not null;

create index if not exists referral_sales_recurring_idx
  on public.referral_sales (recurring)
  where recurring;
