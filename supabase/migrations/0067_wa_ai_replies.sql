-- WhatsApp inbox: "AI active" on a chat. When it is on, BrandGills' AI answers
-- the customer's new messages on the brand's behalf (see lib/whatsapp/ai-reply.ts).
-- It is off for every chat until the brand switches it on in the inbox.

alter table public.wa_conversations
  add column if not exists ai_enabled boolean not null default false;
