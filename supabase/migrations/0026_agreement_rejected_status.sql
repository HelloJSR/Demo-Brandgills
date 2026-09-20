-- A creator can now decline a sent agreement outright (distinct from the
-- collaboration-level "declined" stage, which is for invitations). Kept as
-- its own migration: a new enum value must be committed before any later
-- migration/query can reference it.
alter type public.agreement_status add value if not exists 'rejected';
