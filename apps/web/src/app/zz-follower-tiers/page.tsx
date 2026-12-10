import "../niches-admin.css";
import { PageHeader } from "@/components/ui/PageHeader";
import { FollowerTiersManager } from "@/components/admin/FollowerTiersManager";
import { DEFAULT_FOLLOWER_TIER_LIST } from "@/lib/follower-tiers";

// Local preview of Admin → Influencer Tiers (sample usage numbers). Never pushed.
export default function ZzFollowerTiersPage() {
  return (
    <div style={{ padding: 24, maxWidth: 1200, margin: "0 auto" }}>
      <PageHeader
        title="Influencer Tiers"
        sub="The follower requirement a brand picks on a campaign (Starter, Nano, Micro …). Change a name or where a tier starts and it updates everywhere: the campaign form, who can apply, the Find Creators filters and the reports."
      />
      <FollowerTiersManager initialTiers={DEFAULT_FOLLOWER_TIER_LIST} usage={{ nano: 12, micro: 5, starter: 3 }} />
    </div>
  );
}
