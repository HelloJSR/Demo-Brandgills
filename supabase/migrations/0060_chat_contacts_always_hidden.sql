-- Contact details (phone numbers, e-mails, links, @handles) are never shared in chat.
-- Replaces redact_chat_message(): no "locked" setting, no paid unlock — every
-- message is redacted (BrandGills support notes excepted). Run in the Supabase SQL editor.
create or replace function public.redact_chat_message()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  if new.body is null and new.offer is null then
    return new;
  end if;
  -- BrandGills support notes are never redacted.
  if new.sender_id is not null and exists (select 1 from public.profiles where id = new.sender_id and account_type = 'admin') then
    return new;
  end if;

  new.body := public.redact_contacts(new.body);
  if new.offer is not null then
    if new.offer ? 'deliverables' then
      new.offer := jsonb_set(new.offer, '{deliverables}', to_jsonb(public.redact_contacts(new.offer ->> 'deliverables')));
    end if;
    if new.offer ? 'note' then
      new.offer := jsonb_set(new.offer, '{note}', to_jsonb(public.redact_contacts(new.offer ->> 'note')));
    end if;
  end if;
  return new;
end;
$$;
