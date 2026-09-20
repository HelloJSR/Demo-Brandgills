-- "Send Agreement" from chat: the brand adds its own additional terms on
-- top of the locked scope-of-work/platform terms, then sends — this
-- records that moment and the brand's extra clauses. agreement_status
-- already has 'pending_signature' (added in 0002 but unused until now) —
-- sending moves a still-draft agreement there so both sides know it has
-- actually been reviewed and dispatched, not just auto-generated.
alter table public.agreements
  add column if not exists additional_terms text,
  add column if not exists sent_at timestamptz;
