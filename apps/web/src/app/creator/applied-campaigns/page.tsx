import { getCurrentProfile } from "@/lib/auth/require-role";
import { getAppliedCampaigns } from "@/lib/applied-campaigns-data";
import { PageHeader } from "@/components/ui/PageHeader";
import { AppliedCampaignsBoard } from "@/components/campaigns/AppliedCampaignsBoard";

export default async function AppliedCampaignsPage() {
  const profile = await getCurrentProfile();
  const items = await getAppliedCampaigns(profile.id);

  return (
    <div>
      <PageHeader
        title="Applied Campaigns"
        sub="Track and manage your collaboration requests. Monitor status updates and deadlines in one place."
      />
      <AppliedCampaignsBoard items={items} country={profile.country} />
    </div>
  );
}
