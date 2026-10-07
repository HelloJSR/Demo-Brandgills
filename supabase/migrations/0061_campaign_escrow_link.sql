-- A campaign's budget is secured once, when the brief is posted. This links that
-- ledger row (and the later releases from it) to the campaign so a collaboration
-- can be funded from it instead of debiting the wallet a second time.
-- Run in the Supabase SQL editor.
alter table public.wallet_transactions add column if not exists campaign_id uuid references public.campaigns (id) on delete set null;
create index if not exists wallet_transactions_campaign_idx on public.wallet_transactions (campaign_id) where campaign_id is not null;

-- Best-effort link for locks made before this column existed (same brand + brief title).
update public.wallet_transactions w
set campaign_id = c.id
from public.campaigns c
where w.type = 'campaign_escrow_lock'
  and w.campaign_id is null
  and w.profile_id = c.brand_id
  and w.description = 'Funds secured for campaign brief "' || c.title || '"'
  and not exists (select 1 from public.campaigns c2 where c2.brand_id = c.brand_id and c2.title = c.title and c2.id <> c.id);
