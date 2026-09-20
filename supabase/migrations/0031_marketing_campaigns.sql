-- Brand Panel: Marketing Automation — WhatsApp/Email broadcasts were pure
-- client-side state that vanished on refresh, with no persistence and no
-- real audience count. This gives "Send" somewhere real to write to: the
-- composed campaign, its resolved segment, and its real recipient count
-- (from the brand's actual unlocked-creator network) are saved for real.
-- Status stays 'queued' rather than 'sent' — no WhatsApp Business API or
-- email provider is connected yet, so nothing actually dispatches; this
-- is the queue that a provider integration would consume once connected.
create table public.marketing_campaigns (
  id uuid primary key default gen_random_uuid(),
  brand_id uuid not null references public.profiles (id) on delete cascade,
  channel text not null check (channel in ('email', 'whatsapp')),
  template_id text,
  subject text,
  body text not null,
  segment_categories text[] not null default '{}',
  segment_tiers text[] not null default '{}',
  recipient_count integer not null default 0,
  status text not null default 'queued' check (status in ('queued', 'sent', 'failed', 'cancelled')),
  created_at timestamptz not null default now(),
  sent_at timestamptz
);
create index marketing_campaigns_brand_idx on public.marketing_campaigns (brand_id, created_at desc);

alter table public.marketing_campaigns enable row level security;
create policy "marketing_campaigns: owner manages own" on public.marketing_campaigns
  for all
  using (auth.uid() = brand_id or public.is_admin())
  with check (auth.uid() = brand_id or public.is_admin());

-- The "Automatically notify matching creators..." checkbox on each panel
-- was UI-only too (no save button, an explicit "preview of the setting"
-- hint) — now a real per-channel toggle stored on the brand's own profile.
alter table public.brand_profiles
  add column if not exists auto_notify_email boolean not null default false,
  add column if not exists auto_notify_whatsapp boolean not null default false;
