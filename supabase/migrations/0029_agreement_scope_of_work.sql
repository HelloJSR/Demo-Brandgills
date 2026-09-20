-- The "Scope of Work" opening paragraph was previously always computed
-- from brand/creator/campaign names — now editable like the other
-- sections. Null means "not customized yet" — the UI computes the same
-- auto-generated sentence as a fallback until the brand edits it.
alter table public.agreements
  add column if not exists scope_of_work text;
