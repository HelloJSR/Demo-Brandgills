-- BrandGills — Invite-only campaigns: when a brand posts a campaign with
-- visibility = 'invite_only' (or leaves it 'private'/draft) and attaches
-- creator invitations at creation time, the invited creator still needs to
-- be able to read that campaign row to see what they were invited to —
-- the existing "creators read published" policy only covers visibility =
-- 'public', so it doesn't cover this case.
--
-- campaigns.eligibility (jsonb) already existed since 0002 and was never
-- used by the app until now — no column changes needed here.

create policy "campaigns: invited creators can read" on public.campaigns
  for select
  using (
    exists (
      select 1 from public.collaborations co
      where co.campaign_id = id and co.creator_id = auth.uid()
    )
  );
