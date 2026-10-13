-- BrandGills — WhatsApp Campaign Suite.
--
-- BrandGills is the Meta-verified WhatsApp Business provider: brands don't
-- create a Meta business account, a WhatsApp Business Account or an API app.
-- They switch WhatsApp on here and send through BrandGills' verified line
-- (apps/web/src/lib/whatsapp/provider.ts holds the one platform connection).
--
--   wa_accounts       one row per brand: sender name, status, settings
--   wa_contacts       the brand's own audience (opt-in is required to message)
--   wa_templates      message templates (Meta must approve them before use)
--   wa_campaigns      a template broadcast to a slice of the contacts
--   wa_conversations  one thread per contact (the shared inbox)
--   wa_messages       every message in / out, with its delivery status
--
-- Run after 0064_sales_agents_by_sponsor.sql.

create table if not exists public.wa_accounts (
  brand_id uuid primary key references public.profiles (id) on delete cascade,
  display_name text not null,
  about text,
  business_category text,
  status text not null default 'active' check (status in ('active', 'paused')),
  -- 'shared' = BrandGills' verified line; 'dedicated' = the brand's own number on BrandGills' account.
  sender_mode text not null default 'shared' check (sender_mode in ('shared', 'dedicated')),
  dedicated_requested_at timestamptz,
  dedicated_phone text,
  phone_number_id text,
  optout_keywords text[] not null default '{STOP,UNSUBSCRIBE}',
  welcome_reply text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.wa_contacts (
  id uuid primary key default gen_random_uuid(),
  brand_id uuid not null references public.profiles (id) on delete cascade,
  name text,
  -- Digits only, with country code (E.164 without the +).
  phone text not null check (phone ~ '^[1-9][0-9]{7,14}$'),
  tags text[] not null default '{}',
  opted_in boolean not null default true,
  opted_out_at timestamptz,
  source text not null default 'manual' check (source in ('manual', 'import', 'inbound')),
  created_at timestamptz not null default now(),
  unique (brand_id, phone)
);
create index if not exists wa_contacts_brand_idx on public.wa_contacts (brand_id, created_at desc);
create index if not exists wa_contacts_phone_idx on public.wa_contacts (phone);

create table if not exists public.wa_templates (
  id uuid primary key default gen_random_uuid(),
  brand_id uuid not null references public.profiles (id) on delete cascade,
  name text not null check (name ~ '^[a-z0-9_]{1,60}$'),
  category text not null default 'marketing' check (category in ('marketing', 'utility')),
  language text not null default 'en',
  header_text text,
  body text not null,
  footer text,
  -- [{ "type": "url" | "phone" | "quick_reply", "text": "...", "value": "..." }]
  buttons jsonb not null default '[]'::jsonb,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  rejection_reason text,
  -- The name it is registered under on BrandGills' WhatsApp account.
  provider_name text,
  provider_id text,
  created_at timestamptz not null default now(),
  unique (brand_id, name)
);
create index if not exists wa_templates_brand_idx on public.wa_templates (brand_id, created_at desc);

create table if not exists public.wa_campaigns (
  id uuid primary key default gen_random_uuid(),
  brand_id uuid not null references public.profiles (id) on delete cascade,
  name text not null,
  template_id uuid not null references public.wa_templates (id) on delete restrict,
  -- { "all": true } or { "tags": ["vip", "delhi"] }
  audience jsonb not null default '{"all": true}'::jsonb,
  -- { "1": "{{name}}", "2": "20% off" } — the value for each template variable.
  variables jsonb not null default '{}'::jsonb,
  status text not null default 'draft' check (status in ('draft', 'scheduled', 'sending', 'sent', 'failed', 'cancelled')),
  scheduled_at timestamptz,
  sent_at timestamptz,
  total integer not null default 0,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists wa_campaigns_brand_idx on public.wa_campaigns (brand_id, created_at desc);
create index if not exists wa_campaigns_due_idx on public.wa_campaigns (scheduled_at) where status = 'scheduled';

create table if not exists public.wa_conversations (
  id uuid primary key default gen_random_uuid(),
  brand_id uuid not null references public.profiles (id) on delete cascade,
  contact_id uuid not null references public.wa_contacts (id) on delete cascade,
  status text not null default 'open' check (status in ('open', 'resolved')),
  assigned_to uuid references public.profiles (id) on delete set null,
  labels text[] not null default '{}',
  unread_count integer not null default 0,
  last_message_at timestamptz not null default now(),
  last_message_preview text,
  last_message_direction text check (last_message_direction in ('in', 'out')),
  -- WhatsApp only allows free-form replies for 24 hours after the customer's last message.
  last_inbound_at timestamptz,
  created_at timestamptz not null default now(),
  unique (brand_id, contact_id)
);
create index if not exists wa_conversations_brand_idx on public.wa_conversations (brand_id, last_message_at desc);

create table if not exists public.wa_messages (
  id uuid primary key default gen_random_uuid(),
  brand_id uuid not null references public.profiles (id) on delete cascade,
  conversation_id uuid not null references public.wa_conversations (id) on delete cascade,
  contact_id uuid not null references public.wa_contacts (id) on delete cascade,
  campaign_id uuid references public.wa_campaigns (id) on delete set null,
  template_id uuid references public.wa_templates (id) on delete set null,
  direction text not null check (direction in ('in', 'out')),
  -- 'note' = an internal team note, never sent to the customer.
  kind text not null default 'text' check (kind in ('text', 'template', 'note')),
  body text not null,
  -- queued = saved, waiting for the WhatsApp line; sent/delivered/read come back from WhatsApp.
  status text not null default 'queued' check (status in ('queued', 'sent', 'delivered', 'read', 'failed', 'received')),
  error text,
  -- What to send for a template message: { "name": "...", "language": "en", "params": ["..."] }.
  payload jsonb,
  provider_message_id text,
  sent_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists wa_messages_conversation_idx on public.wa_messages (conversation_id, created_at);
create index if not exists wa_messages_campaign_idx on public.wa_messages (campaign_id) where campaign_id is not null;
create index if not exists wa_messages_provider_idx on public.wa_messages (provider_message_id) where provider_message_id is not null;
create index if not exists wa_messages_brand_idx on public.wa_messages (brand_id, created_at desc);

-- ---------------------------------------------------------------------------
-- Row level security: the brand itself, or its workspace team (viewers read,
-- editors and above write). Admins see everything. Inbound messages and
-- delivery receipts are written by the webhook with the service role.
-- ---------------------------------------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array['wa_accounts', 'wa_contacts', 'wa_templates', 'wa_campaigns', 'wa_conversations', 'wa_messages']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists %I on public.%I', t || ': team reads', t);
    execute format('drop policy if exists %I on public.%I', t || ': editors write', t);
    execute format(
      'create policy %I on public.%I for select using (public.acts_for(brand_id) or public.is_admin())',
      t || ': team reads', t
    );
    execute format(
      'create policy %I on public.%I for all using (public.acts_for(brand_id, ''editor'') or public.is_admin()) with check (public.acts_for(brand_id, ''editor'') or public.is_admin())',
      t || ': editors write', t
    );
  end loop;
end;
$$;
