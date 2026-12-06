import "../../niches-admin.css";
import { PageHeader } from "@/components/ui/PageHeader";
import { FollowerTiersManager } from "@/components/admin/FollowerTiersManager";
import { getFollowerTiers, tierUsage } from "@/lib/follower-tiers-server";

// Admin → Influencer Tiers: the follower bands brands pick as a campaign's
// creator requirement, also the Find Creators quick filters and the reports.
export default async function AdminFollowerTiersPage() {
  const [tiers, usage] = await Promise.all([getFollowerTiers(), tierUsage()]);
  return (
    <div>
      <PageHeader
        title="Influencer Tiers"
        sub="The follower requirement a brand picks on a campaign (Starter, Nano, Micro …). Change a name or where a tier starts and it updates everywhere: the campaign form, who can apply, the Find Creators filters and the reports."
      />
      <FollowerTiersManager initialTiers={tiers} usage={usage} />
    </div>
  );
}
