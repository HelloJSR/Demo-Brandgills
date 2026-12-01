-- 0098: save the WiFi Customers filters as a group.
-- Brand → WiFi Marketing → Customers: pick filters (visits, last visit, days this
-- week, weekdays/weekends, time of day, tag, offers) and "Save as group". The
-- group keeps the filters and updates by itself as guests come and go.
-- Run in the Supabase SQL editor (any time after 0091).

alter table public.wifi_segments add column if not exists filters jsonb;
