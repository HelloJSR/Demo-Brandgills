-- Screenshots on support messages: a list of { url, name }.
alter table public.support_messages add column if not exists attachments jsonb not null default '[]'::jsonb;
