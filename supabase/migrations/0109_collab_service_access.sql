-- 0109: Service-based (digital item) campaigns. Instead of shipping a product, the brand
-- shares the service access in the deal chat: a link, a user ID and a password. The
-- creator taps "Received" and the delivery clock starts, as for a product.
-- Shared at / received at reuse product_shipped_at / product_received_at (0106).
-- Run in the Supabase SQL editor after 0106. Safe to run more than once.

alter table public.collaborations add column if not exists service_access jsonb;
