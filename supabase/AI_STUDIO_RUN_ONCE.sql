-- BrandGills: everything the AI Content Studio needs (Content Calendar, Emails, Messaging).
-- Paste this whole file into the Supabase SQL Editor (Dashboard -> SQL Editor -> New query) and press Run.
--
-- It runs, in order:
--   1. 0065 + 0066  WhatsApp suite (contacts, templates, campaigns, inbox)   -> Messaging page
--   2. 0068         Email Marketing suite (customers, templates, campaigns) -> Emails page
--   3. 0101         content_campaigns                                       -> Content Calendar
--   4. 0102         tags on email templates                                 -> Emails tags
--   5. 0103         tags on WhatsApp templates                              -> Messaging tags
--   6. 0104         design + html on email templates                         -> Email builder
--
-- Safe to run more than once: parts that are already there are skipped.
-- It all runs as one transaction: if anything fails, nothing is changed. Send the error to the developer.
-- Needs the workspace helpers from 0051 (public.acts_for) and public.is_admin, which the app already uses.

begin;


-- =============================================================================
-- 1. WhatsApp suite (migrations 0065 + 0066)
-- =============================================================================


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


-- BrandGills — WhatsApp Campaign Suite, pro features.
--
-- Adds what the campaign wizard, campaign reports and the HQChat-style inbox
-- need on top of 0065_whatsapp_suite.sql:
--
--   Templates   media headers (image / video / document), samples, four button
--               types (quick reply, website, call, copy offer code)
--   Campaigns   a snapshotted recipient list, send rounds (first send + every
--               resend), frequency cap, A/B tests, tracked links, button clicks
--   Inbox       custom colour labels, quick replies, pending status, replies,
--               reactions, starred / hidden messages, media messages
--   Account     greeting and away messages with business hours
--
-- Run after 0065_whatsapp_suite.sql. Safe to run more than once.

-- ---------------------------------------------------------------------------
-- Templates
-- ---------------------------------------------------------------------------
alter table public.wa_templates add column if not exists header_type text not null default 'none';
alter table public.wa_templates drop constraint if exists wa_templates_header_type_check;
alter table public.wa_templates add constraint wa_templates_header_type_check check (header_type in ('none', 'text', 'image', 'video', 'document'));
update public.wa_templates set header_type = 'text' where header_type = 'none' and header_text is not null and header_text <> '';
-- The sample file Meta reviews with a media header (public URL in the wa-media bucket).
alter table public.wa_templates add column if not exists header_media_url text;
alter table public.wa_templates add column if not exists header_media_name text;
-- Sample values: one for a {{1}} in a text header, one per body variable.
alter table public.wa_templates add column if not exists header_example text;
alter table public.wa_templates add column if not exists examples jsonb not null default '[]'::jsonb;
-- buttons: [{ "type": "quick_reply" | "url" | "phone" | "copy_code", "text", "value",
--             "url_type": "static" | "dynamic", "example", "tracked": true }]

-- ---------------------------------------------------------------------------
-- Contacts: why somebody opted out
-- ---------------------------------------------------------------------------
alter table public.wa_contacts add column if not exists opt_out_reason text;
alter table public.wa_contacts add column if not exists created_by uuid references public.profiles (id) on delete set null;

-- ---------------------------------------------------------------------------
-- Campaigns
-- ---------------------------------------------------------------------------
alter table public.wa_campaigns add column if not exists description text;
alter table public.wa_campaigns add column if not exists frequency_cap_hours integer;
alter table public.wa_campaigns drop constraint if exists wa_campaigns_frequency_cap_check;
alter table public.wa_campaigns add constraint wa_campaigns_frequency_cap_check check (frequency_cap_hours is null or frequency_cap_hours between 1 and 720);
-- Value for a text header's {{1}}, or the public media URL for a media header.
alter table public.wa_campaigns add column if not exists header_value text;
-- One value per button that needs one on every send (dynamic link ending, offer code).
alter table public.wa_campaigns add column if not exists button_values jsonb not null default '[]'::jsonb;
alter table public.wa_campaigns add column if not exists ab_group_id uuid;
alter table public.wa_campaigns add column if not exists ab_variant text;
alter table public.wa_campaigns drop constraint if exists wa_campaigns_ab_variant_check;
alter table public.wa_campaigns add constraint wa_campaigns_ab_variant_check check (ab_variant is null or ab_variant in ('A', 'B'));
alter table public.wa_campaigns add column if not exists timezone text;
alter table public.wa_campaigns add column if not exists started_at timestamptz;
alter table public.wa_campaigns add column if not exists resend_count integer not null default 0;
alter table public.wa_campaigns add column if not exists last_error text;

-- The people a campaign goes to, fixed when the campaign is created, so the
-- report stays true even if contacts or tags change later.
create table if not exists public.wa_campaign_recipients (
  id uuid primary key default gen_random_uuid(),
  brand_id uuid not null references public.profiles (id) on delete cascade,
  campaign_id uuid not null references public.wa_campaigns (id) on delete cascade,
  contact_id uuid references public.wa_contacts (id) on delete set null,
  contact_name text,
  phone text not null,
  -- skipped = opted out, or messaged too recently (frequency cap).
  status text not null default 'pending' check (status in ('pending', 'sent', 'delivered', 'read', 'failed', 'skipped')),
  provider_message_id text,
  error text,
  error_code text,
  replied boolean not null default false,
  replied_at timestamptz,
  sent_at timestamptz,
  delivered_at timestamptz,
  read_at timestamptz,
  attempt_count integer not null default 0,
  last_attempt_at timestamptz,
  created_at timestamptz not null default now(),
  unique (campaign_id, phone)
);
create index if not exists wa_campaign_recipients_campaign_idx on public.wa_campaign_recipients (campaign_id, status);
create index if not exists wa_campaign_recipients_brand_phone_idx on public.wa_campaign_recipients (brand_id, phone, sent_at desc);
create index if not exists wa_campaign_recipients_provider_idx on public.wa_campaign_recipients (provider_message_id) where provider_message_id is not null;

-- Campaigns sent before this update: build their recipient list from the messages they sent.
insert into public.wa_campaign_recipients (brand_id, campaign_id, contact_id, contact_name, phone, status, provider_message_id, error, sent_at, attempt_count, last_attempt_at, created_at)
select distinct on (m.campaign_id, c.phone)
       m.brand_id, m.campaign_id, c.id, c.name, c.phone,
       case m.status when 'queued' then 'pending' when 'received' then 'sent' else m.status end,
       m.provider_message_id, m.error,
       case when m.status in ('sent', 'delivered', 'read') then m.created_at end,
       case when m.status = 'queued' then 0 else 1 end,
       case when m.status = 'queued' then null else m.created_at end,
       m.created_at
from public.wa_messages m
join public.wa_contacts c on c.id = m.contact_id
where m.campaign_id is not null and m.direction = 'out'
order by m.campaign_id, c.phone, m.created_at desc
on conflict (campaign_id, phone) do nothing;

-- Every time a campaign is sent (the first send and each resend) is a round;
-- every number tried in it keeps its own outcome.
create table if not exists public.wa_campaign_rounds (
  id uuid primary key default gen_random_uuid(),
  brand_id uuid not null references public.profiles (id) on delete cascade,
  campaign_id uuid not null references public.wa_campaigns (id) on delete cascade,
  round_no integer not null,
  kind text not null check (kind in ('initial', 'resend')),
  triggered_by uuid references public.profiles (id) on delete set null,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  unique (campaign_id, round_no)
);

create table if not exists public.wa_campaign_attempts (
  id uuid primary key default gen_random_uuid(),
  brand_id uuid not null references public.profiles (id) on delete cascade,
  campaign_id uuid not null references public.wa_campaigns (id) on delete cascade,
  round_id uuid not null references public.wa_campaign_rounds (id) on delete cascade,
  recipient_id uuid not null references public.wa_campaign_recipients (id) on delete cascade,
  provider_message_id text,
  status text not null check (status in ('sent', 'delivered', 'read', 'failed', 'skipped')),
  error text,
  error_code text,
  attempted_at timestamptz not null default now(),
  delivered_at timestamptz,
  read_at timestamptz,
  unique (round_id, recipient_id)
);
create index if not exists wa_campaign_attempts_campaign_idx on public.wa_campaign_attempts (campaign_id);
create index if not exists wa_campaign_attempts_provider_idx on public.wa_campaign_attempts (provider_message_id) where provider_message_id is not null;

-- Who tapped which button: quick-reply taps (reported by WhatsApp) and opens
-- of tracked website buttons (they pass through /api/whatsapp/link first).
create table if not exists public.wa_button_clicks (
  id uuid primary key default gen_random_uuid(),
  brand_id uuid not null references public.profiles (id) on delete cascade,
  campaign_id uuid references public.wa_campaigns (id) on delete cascade,
  recipient_id uuid references public.wa_campaign_recipients (id) on delete cascade,
  conversation_id uuid references public.wa_conversations (id) on delete set null,
  kind text not null default 'quick_reply' check (kind in ('quick_reply', 'link')),
  button_index integer,
  button_text text not null,
  phone text,
  clicked_at timestamptz not null default now()
);
create index if not exists wa_button_clicks_campaign_idx on public.wa_button_clicks (campaign_id);

-- One token per recipient per tracked website button.
create table if not exists public.wa_tracked_links (
  token text primary key,
  brand_id uuid not null references public.profiles (id) on delete cascade,
  campaign_id uuid references public.wa_campaigns (id) on delete cascade,
  recipient_id uuid references public.wa_campaign_recipients (id) on delete cascade,
  phone text,
  button_index integer,
  button_text text,
  destination text not null,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Inbox
-- ---------------------------------------------------------------------------
alter table public.wa_conversations drop constraint if exists wa_conversations_status_check;
alter table public.wa_conversations add constraint wa_conversations_status_check check (status in ('open', 'pending', 'resolved'));
-- The campaign a conversation was started by, so a reply counts for it.
alter table public.wa_conversations add column if not exists source_campaign_id uuid references public.wa_campaigns (id) on delete set null;

create table if not exists public.wa_labels (
  id uuid primary key default gen_random_uuid(),
  brand_id uuid not null references public.profiles (id) on delete cascade,
  name text not null,
  color text not null default '#B8860B',
  created_at timestamptz not null default now(),
  unique (brand_id, name)
);

create table if not exists public.wa_quick_replies (
  id uuid primary key default gen_random_uuid(),
  brand_id uuid not null references public.profiles (id) on delete cascade,
  shortcut text not null,
  message text not null,
  created_at timestamptz not null default now(),
  unique (brand_id, shortcut)
);

alter table public.wa_messages drop constraint if exists wa_messages_kind_check;
alter table public.wa_messages add constraint wa_messages_kind_check check (kind in ('text', 'template', 'note', 'media', 'button'));
-- image | video | audio | document | sticker | location | contacts
alter table public.wa_messages add column if not exists media_type text;
-- Outbound files live in the wa-media bucket; inbound ones are fetched from WhatsApp by media_id.
alter table public.wa_messages add column if not exists media_url text;
alter table public.wa_messages add column if not exists media_id text;
alter table public.wa_messages add column if not exists media_mime text;
alter table public.wa_messages add column if not exists file_name text;
alter table public.wa_messages add column if not exists reply_to_id uuid references public.wa_messages (id) on delete set null;
alter table public.wa_messages add column if not exists starred boolean not null default false;
-- "Delete for me": hidden from the inbox, never unsent on the customer's phone.
alter table public.wa_messages add column if not exists hidden boolean not null default false;
alter table public.wa_messages add column if not exists reaction text;
alter table public.wa_messages add column if not exists customer_reaction text;
create index if not exists wa_messages_starred_idx on public.wa_messages (conversation_id) where starred;

-- ---------------------------------------------------------------------------
-- Account: greeting and away messages
-- ---------------------------------------------------------------------------
alter table public.wa_accounts add column if not exists greeting_enabled boolean not null default true;
alter table public.wa_accounts add column if not exists away_enabled boolean not null default false;
alter table public.wa_accounts add column if not exists away_message text;
-- { "days": [1,2,3,4,5], "open": "09:00", "close": "18:00", "tz": "Asia/Kolkata" } — days: 0 = Sunday.
alter table public.wa_accounts add column if not exists business_hours jsonb;

-- ---------------------------------------------------------------------------
-- Files: template samples and chat attachments
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public)
values ('wa-media', 'wa-media', true)
on conflict (id) do nothing;

drop policy if exists "wa-media: public read" on storage.objects;
create policy "wa-media: public read" on storage.objects
  for select
  using (bucket_id = 'wa-media');

-- ---------------------------------------------------------------------------
-- Row level security: same model as 0065 — the brand and its workspace team
-- read, editors and above write. Rounds, attempts, clicks and tracked links
-- are written by the server (service role) only.
-- ---------------------------------------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array['wa_campaign_recipients', 'wa_labels', 'wa_quick_replies']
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

  foreach t in array array['wa_campaign_rounds', 'wa_campaign_attempts', 'wa_button_clicks', 'wa_tracked_links']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists %I on public.%I', t || ': team reads', t);
    execute format(
      'create policy %I on public.%I for select using (public.acts_for(brand_id) or public.is_admin())',
      t || ': team reads', t
    );
  end loop;
end;
$$;


-- =============================================================================
-- 2. Email Marketing suite (migration 0068)
-- =============================================================================


-- BrandGills — Email Marketing suite (Brand → Marketing Automation → Email).
--
-- Brands send through BrandGills' one Resend connection (lib/email.ts); they do
-- not bring their own mail account. Each brand has its own audience, templates,
-- campaigns, automations and a log of every email.
--
--   email_settings     sender name, reply-to, signature, footer, pause switch
--   email_contacts     the brand's own audience (unsubscribed people are never mailed)
--   email_templates    saved subject + message, with {{name}} / {{brand_name}} placeholders
--   email_campaigns    one subject + message sent to a slice of the audience
--   email_automations  "when a contact is added / tagged, send this email"
--   email_messages     every email in / out: the Email Inbox and the campaign recipient list
--
-- Run after 0067_wa_ai_replies.sql. Safe to run more than once.

create table if not exists public.email_settings (
  brand_id uuid primary key references public.profiles (id) on delete cascade,
  sender_name text not null,
  reply_to text,
  signature text,
  -- Postal address / company line shown under every marketing email.
  footer text,
  paused boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.email_contacts (
  id uuid primary key default gen_random_uuid(),
  brand_id uuid not null references public.profiles (id) on delete cascade,
  name text,
  -- Stored in lower case.
  email text not null check (email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'),
  tags text[] not null default '{}',
  subscribed boolean not null default true,
  unsubscribed_at timestamptz,
  source text not null default 'manual' check (source in ('manual', 'import', 'creator', 'unsubscribe')),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (brand_id, email)
);
create index if not exists email_contacts_brand_idx on public.email_contacts (brand_id, created_at desc);

create table if not exists public.email_templates (
  id uuid primary key default gen_random_uuid(),
  brand_id uuid not null references public.profiles (id) on delete cascade,
  name text not null,
  subject text not null,
  body text not null,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (brand_id, name)
);
create index if not exists email_templates_brand_idx on public.email_templates (brand_id, created_at desc);

create table if not exists public.email_campaigns (
  id uuid primary key default gen_random_uuid(),
  brand_id uuid not null references public.profiles (id) on delete cascade,
  name text not null,
  subject text not null,
  body text not null,
  template_id uuid references public.email_templates (id) on delete set null,
  -- { "all": true } or { "tags": ["vip", "delhi"] }
  audience jsonb not null default '{"all": true}'::jsonb,
  -- queued = saved, waiting for the e-mail provider to be connected.
  status text not null default 'draft' check (status in ('draft', 'queued', 'sent', 'failed', 'cancelled')),
  sent_at timestamptz,
  total integer not null default 0,
  sent_count integer not null default 0,
  failed_count integer not null default 0,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists email_campaigns_brand_idx on public.email_campaigns (brand_id, created_at desc);

create table if not exists public.email_automations (
  id uuid primary key default gen_random_uuid(),
  brand_id uuid not null references public.profiles (id) on delete cascade,
  name text not null,
  trigger text not null check (trigger in ('contact_added', 'tag_added')),
  -- Only for 'tag_added': which tag starts it.
  tag text,
  subject text not null,
  body text not null,
  active boolean not null default true,
  sent_count integer not null default 0,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists email_automations_brand_idx on public.email_automations (brand_id, created_at desc);

create table if not exists public.email_messages (
  id uuid primary key default gen_random_uuid(),
  brand_id uuid not null references public.profiles (id) on delete cascade,
  contact_id uuid references public.email_contacts (id) on delete set null,
  campaign_id uuid references public.email_campaigns (id) on delete cascade,
  automation_id uuid references public.email_automations (id) on delete set null,
  direction text not null default 'out' check (direction in ('in', 'out')),
  kind text not null default 'direct' check (kind in ('campaign', 'automation', 'direct')),
  to_email text not null,
  to_name text,
  subject text not null,
  body text not null,
  -- queued = saved, waiting for the e-mail provider; skipped = unsubscribed or paused.
  status text not null default 'queued' check (status in ('queued', 'sent', 'failed', 'skipped', 'received')),
  error text,
  provider_message_id text,
  sent_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists email_messages_brand_idx on public.email_messages (brand_id, created_at desc);
create index if not exists email_messages_campaign_idx on public.email_messages (campaign_id) where campaign_id is not null;
create index if not exists email_messages_contact_idx on public.email_messages (contact_id, created_at) where contact_id is not null;

-- ---------------------------------------------------------------------------
-- Row level security: the brand itself, or its workspace team (viewers read,
-- editors and above write). Admins see everything. Unsubscribes come from the
-- public link in each email and are written with the service role.
-- ---------------------------------------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array['email_settings', 'email_contacts', 'email_templates', 'email_campaigns', 'email_automations', 'email_messages']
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


-- =============================================================================
-- 3. Content Calendar (migration 0101)
-- =============================================================================

-- 0101: AI Content Studio campaign calendar (Brand → AI Content Studio).
--
-- content_campaigns is the brand's campaign plan: one row per planned campaign on
-- any channel (email, social post, WhatsApp, push notification; ads later), with
-- the date it should go out. The calendar also shows the real WhatsApp and Email
-- suite campaigns next to these rows; those stay in their own tables.
--
--   status  draft     → an idea or a draft, not approved yet
--           scheduled → approved for its date
--           sent      → it went out (marked by the brand)
--           failed    → it didn't go out
--   ready   true once someone has reviewed the content ("Ready to send")
--
-- Run in the Supabase SQL editor after 0100. Safe to run more than once.

create table if not exists public.content_campaigns (
  id uuid primary key default gen_random_uuid(),
  brand_id uuid not null references public.profiles (id) on delete cascade,
  channel text not null check (channel in ('email', 'social', 'whatsapp', 'push', 'ads')),
  name text not null check (char_length(name) between 1 and 120),
  brief text check (brief is null or char_length(brief) <= 2000),
  status text not null default 'draft' check (status in ('draft', 'scheduled', 'sent', 'failed')),
  ready boolean not null default false,
  start_at timestamptz not null,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists content_campaigns_brand_start_idx on public.content_campaigns (brand_id, start_at);

-- The brand itself, or its workspace team (viewers read, editors and above write).
-- Admins see everything.
alter table public.content_campaigns enable row level security;
drop policy if exists "content_campaigns: team reads" on public.content_campaigns;
drop policy if exists "content_campaigns: editors write" on public.content_campaigns;
create policy "content_campaigns: team reads" on public.content_campaigns
  for select using (public.acts_for(brand_id) or public.is_admin());
create policy "content_campaigns: editors write" on public.content_campaigns
  for all using (public.acts_for(brand_id, 'editor') or public.is_admin())
  with check (public.acts_for(brand_id, 'editor') or public.is_admin());


-- =============================================================================
-- 4. Tags on email templates (migration 0102)
-- =============================================================================

-- 0102: tags on email templates (Brand → AI Content Studio → Emails).
-- Brands tag their templates ("Diwali", "Welcome", "Offers") to filter and group
-- them. The templates themselves are the Email Marketing suite's (0068), so a
-- template made in the studio is also there for campaigns and automations.
-- Run in the Supabase SQL editor after 0068. Safe to run more than once.

alter table public.email_templates add column if not exists tags text[] not null default '{}';
create index if not exists email_templates_tags_idx on public.email_templates using gin (tags);


-- =============================================================================
-- 5. Tags on WhatsApp templates (migration 0103)
-- =============================================================================

-- 0103: tags on WhatsApp message templates (Brand → AI Content Studio → Messaging).
-- Brands tag their templates ("Offers", "Festive", "Follow-up") to filter and group
-- them. The templates are the WhatsApp suite's (0065 / 0066), so a template made in
-- the studio is also there for WhatsApp campaigns and the inbox.
-- Run in the Supabase SQL editor after 0066. Safe to run more than once.

alter table public.wa_templates add column if not exists tags text[] not null default '{}';
create index if not exists wa_templates_tags_idx on public.wa_templates using gin (tags);



-- =============================================================================
-- 6. Email builder storage (migration 0104)
-- =============================================================================

-- 0104: drag-and-drop email builder (Brand → AI Content Studio → Emails → editor).
-- design  the builder's own data (blocks, global styles, subject, preview text), so a
--         template opens again exactly as it was built
-- html    the finished email, ready to send
-- The plain-text "body" stays filled (from the design), so campaigns and automations
-- that read it keep working. Run in the Supabase SQL editor after 0068 / 0102.
-- Safe to run more than once.

alter table public.email_templates add column if not exists design jsonb;
alter table public.email_templates add column if not exists html text;

commit;
