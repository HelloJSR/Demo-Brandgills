import { getCurrentProfile } from "@/lib/auth/require-role";
import { getCreatorCampaignBoard, getCreatorRequests } from "@/lib/creator-campaigns-data";
import { createClient } from "@/lib/supabase/server";
import { parseLocation } from "@/lib/geo-regions";
import { resolvePlaces } from "@/lib/geo-resolve";
import { haversineKm, isAnywhere } from "@/lib/geo-distance";
import { PageHeader } from "@/components/ui/PageHeader";
import { CampaignBrowseBoard } from "@/components/campaigns/CampaignBrowseBoard";
import { pageAccess } from "@/lib/features";
import { getNicheNames } from "@/lib/niches";

export default async function CreatorCampaignsPage() {
  const profile = await getCurrentProfile();
  const supabase = await createClient();
  const [{ items }, requests, { data: creatorProfile }] = await Promise.all([
    getCreatorCampaignBoard(profile.id),
    getCreatorRequests(profile.id),
    supabase.from("creator_profiles").select("location").eq("profile_id", profile.id).maybeSingle(),
  ]);
  // New, applied and rejected campaigns only — active and completed ones live in
  // My Collaborations.
  // An invitation waiting for an answer is under Requests, not Applied.
  const browsable = items.filter((i) => (i.status === "open" || i.status === "applied" || i.status === "rejected") && i.collabStage !== "invitation");

  // Start on the creator's registered country and state (the filter can be
  // widened or changed). Within it, campaigns are ordered by distance from the
  // creator's city — the circle widens from there.
  const home = parseLocation(creatorProfile?.location);
  const country = profile.country ?? home.country;
  const defaultRegion = { country, state: home.country === country ? home.state : null, city: null };

  const homeText = creatorProfile?.location?.trim() || null;
  const originPoint = homeText ? (await resolvePlaces([homeText], country)).get(homeText) ?? null : null;
  const distances: Record<string, number> = {};
  if (originPoint) {
    const spots = await resolvePlaces(browsable.map((i) => i.campaign.location ?? "").filter((l) => !isAnywhere(l)));
    for (const i of browsable) {
      const at = spots.get((i.campaign.location ?? "").trim());
      if (at) distances[i.campaign.id] = Math.round(haversineKm(originPoint, at));
    }
  }
  const detailsLocked = (await pageAccess(profile.id, "creator.campaign_details")).state !== "open";
  const origin = homeText ? { label: homeText.split(",")[0].trim(), located: !!originPoint } : null;

  return (
    <div>
      <PageHeader title="Find Collaborations" sub="Discover new brand collaborations you can apply to." />
      <CampaignBrowseBoard items={browsable} niches={await getNicheNames()} requests={requests} country={profile.country} defaultRegion={defaultRegion} origin={origin} distances={distances} detailsLocked={detailsLocked} />
    </div>
  );
}
