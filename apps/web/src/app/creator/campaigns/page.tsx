import { getCurrentProfile } from "@/lib/auth/require-role";
import { getCreatorCampaignBoard } from "@/lib/creator-campaigns-data";
import { createClient } from "@/lib/supabase/server";
import { parseLocation } from "@/lib/geo-regions";
import { PageHeader } from "@/components/ui/PageHeader";
import { CampaignBrowseBoard } from "@/components/campaigns/CampaignBrowseBoard";

export default async function CreatorCampaignsPage() {
  const profile = await getCurrentProfile();
  const supabase = await createClient();
  const [{ items }, { data: creatorProfile }] = await Promise.all([
    getCreatorCampaignBoard(profile.id),
    supabase.from("creator_profiles").select("location").eq("profile_id", profile.id).maybeSingle(),
  ]);
  // New, applied and rejected campaigns only — active and completed ones live in
  // My Collaborations.
  const browsable = items.filter((i) => i.status === "open" || i.status === "applied" || i.status === "rejected");

  // Start on the creator's registered country, narrowed to the state their
  // profile location falls in (only when it's in that same country).
  const home = parseLocation(creatorProfile?.location);
  const country = profile.country ?? home.country;
  const defaultRegion = { country, state: home.state && (!country || home.country === country) ? home.state : null, city: null };

  return (
    <div>
      <PageHeader title="Find Collaborations" sub="Discover new brand collaborations you can apply to." />
      <CampaignBrowseBoard items={browsable} country={profile.country} defaultRegion={defaultRegion} />
    </div>
  );
}
