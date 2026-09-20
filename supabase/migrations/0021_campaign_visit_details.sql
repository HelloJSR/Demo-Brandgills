-- BrandGills — On-site Visit execution mode needs its own venue/date/time,
-- distinct from the general campaign `location` (which is used as a
-- discovery/eligibility filter, not necessarily the shoot address). All
-- three are only mandatory client-side when execution_mode = 'onsite'; kept
-- nullable here since remote campaigns never fill them in.

alter table public.campaigns
  add column visit_location text,
  add column visit_date date,
  add column visit_time text;
