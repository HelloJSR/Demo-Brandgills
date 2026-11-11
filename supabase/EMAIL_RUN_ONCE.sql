-- BrandGills: Email Marketing suite. Paste this whole file into the Supabase SQL Editor and press Run.
-- It is migration 0068. Safe to run more than once. Delete this file afterwards.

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
