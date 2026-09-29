import Link from "next/link";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { getCreatorCampaignBoard } from "@/lib/creator-campaigns-data";
import { PageHeader } from "@/components/ui/PageHeader";
import { CampaignBrowseBoard } from "@/components/campaigns/CampaignBrowseBoard";

export default async function CreatorCampaignsPage() {
  const profile = await getCurrentProfile();
  const { items } = await getCreatorCampaignBoard(profile.id);
  // Only campaigns the creator hasn't applied to or joined yet — applied,
  // active and completed ones live in My Collaborations.
  const open = items.filter((i) => i.status === "open");
  const tracked = items.length - open.length;

  return (
    <div>
      <PageHeader
        title="Find Collaborations"
        sub="Discover new brand collaborations you can apply to."
        actions={
          tracked > 0 ? (
            <Link href="/creator/collaborations" className="btn btn-secondary">
              My Collaborations ({tracked})
            </Link>
          ) : undefined
        }
      />
      <CampaignBrowseBoard items={open} country={profile.country} />
    </div>
  );
}
