-- Sales Team → My Leads: a new first status, "Interested", before "On process".
-- Safe to run more than once.
alter table public.sales_leads drop constraint if exists sales_leads_status_check;
alter table public.sales_leads
  add constraint sales_leads_status_check check (status in ('interested', 'on_process', 'paid', 'not_interested'));

alter table public.sales_lead_updates drop constraint if exists sales_lead_updates_status_check;
alter table public.sales_lead_updates
  add constraint sales_lead_updates_status_check check (status in ('interested', 'on_process', 'paid', 'not_interested'));
