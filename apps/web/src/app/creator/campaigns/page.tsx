import { getCurrentProfile } from "@/lib/auth/require-role";
import { getCreatorCampaignBoard } from "@/lib/creator-campaigns-data";
import { PageHeader } from "@/components/ui/PageHeader";
import { CampaignBrowseBoard } from "@/components/campaigns/CampaignBrowseBoard";

export default async function CreatorCampaignsPage() {
  const profile = await getCurrentProfile();
  const { items } = await getCreatorCampaignBoard(profile.id);

  return (
    <div>
      <PageHeader title="Find Collaborations" sub="Discover brand collaborations and track every one you're part of." />
      <CampaignBrowseBoard items={items} country={profile.country} />
    </div>
  );
}
