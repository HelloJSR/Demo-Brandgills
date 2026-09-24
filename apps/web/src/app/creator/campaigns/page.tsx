import { getCurrentProfile } from "@/lib/auth/require-role";
import { getCreatorCampaignBoard } from "@/lib/creator-campaigns-data";
import { PageHeader } from "@/components/ui/PageHeader";
import { MetricCard } from "@/components/dashboard/MetricCard";
import { CampaignBrowseBoard } from "@/components/campaigns/CampaignBrowseBoard";
import { fmtCurrencyLocalized } from "@/lib/currency";

export default async function CreatorCampaignsPage() {
  const profile = await getCurrentProfile();
  const { items, stats } = await getCreatorCampaignBoard(profile.id);

  return (
    <div>
      <PageHeader title="Find Collaborations" sub="Discover brand collaborations and track every one you're part of." />

      <div className="grid grid-4 gap-16 mb-16">
        <MetricCard
          label="Active Collaborations"
          value={stats.activeCount}
          icon="collab"
          note={stats.deliverablesDueSoon > 0 ? `${stats.deliverablesDueSoon} deliverable${stats.deliverablesDueSoon === 1 ? "" : "s"} due soon` : undefined}
        />
        <MetricCard label="Open Opportunities" value={stats.openCount} icon="campaigns" note="Matched to your profile" />
        <MetricCard
          label="Applications"
          value={stats.applicationsCount}
          icon="send"
          note={stats.applicationsPendingCount > 0 ? `${stats.applicationsPendingCount} currently under review` : undefined}
        />
        <MetricCard label="Potential Earnings" value={fmtCurrencyLocalized(stats.potentialEarnings, profile.country)} icon="wallet" note="Across active work" />
      </div>

      <CampaignBrowseBoard items={items} country={profile.country} />
    </div>
  );
}
