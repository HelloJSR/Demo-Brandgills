-- One username, one account: the same name can't be used twice, whatever the capital letters
-- or a leading "@". Names that are already duplicated are left alone (and listed in the notice)
-- so the index can be added once the admin has sorted them out.
do $$
declare
  dupes text;
begin
  select string_agg(n, ', ') into dupes
  from (
    select lower(ltrim(username, '@')) as n
    from public.profiles
    where username is not null and username <> ''
    group by 1
    having count(*) > 1
  ) d;

  if dupes is null then
    create unique index if not exists profiles_username_unique_ci
      on public.profiles (lower(ltrim(username, '@')))
      where username is not null and username <> '';
  else
    raise notice 'Duplicate usernames found (%). Fix them, then run this migration again.', dupes;
  end if;
end $$;
