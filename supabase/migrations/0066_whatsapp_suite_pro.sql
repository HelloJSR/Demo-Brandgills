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
