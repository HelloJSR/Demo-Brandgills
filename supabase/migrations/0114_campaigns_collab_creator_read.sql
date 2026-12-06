-- A creator working on a campaign (they have a collaboration on it) can always
-- read that campaign's brief, even after applications close or when it is
-- invite-only. The old policy compared the collaboration with itself
-- (co.campaign_id = co.id), so it never matched and the brief disappeared for
-- the creator once the campaign stopped being public and open.
-- Only collaborations is checked here (its policies don't read campaigns), so
-- there is no policy loop.

drop policy if exists "campaigns: invited creators can read" on public.campaigns;
create policy "campaigns: invited creators can read" on public.campaigns
  for select
  using (
    exists (
      select 1
      from public.collaborations co
      where co.campaign_id = campaigns.id
        and co.creator_id = auth.uid()
    )
  );
