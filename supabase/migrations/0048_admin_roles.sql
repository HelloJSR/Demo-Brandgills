-- BrandGills — admin team roles.
--
-- null / 'super' = full access (every existing admin stays a super admin).
-- operations / finance / support / content = only their sections of the
-- Admin Console. The app enforces the sections (routes + actions); this
-- column itself can only be changed through the service role, so an admin
-- can never raise their own role.
-- Run after 0047_brand_creator_lists.sql.

alter table public.profiles
  add column if not exists admin_role text
  check (admin_role is null or admin_role in ('super', 'operations', 'finance', 'support', 'content'));

create or replace function public.guard_admin_role()
returns trigger
language plpgsql
as $$
begin
  if current_user in ('authenticated', 'anon') and new.admin_role is distinct from old.admin_role then
    raise exception 'Admin roles can only be changed by a super admin.';
  end if;
  return new;
end;
$$;

drop trigger if exists profiles_guard_admin_role on public.profiles;
create trigger profiles_guard_admin_role
  before update on public.profiles
  for each row
  execute function public.guard_admin_role();
