import { getCurrentProfile } from "@/lib/auth/require-role";
import { getCreatorDeliverableGroups } from "@/lib/deliverables-data";
import { PageHeader } from "@/components/ui/PageHeader";
import { MetricCard } from "@/components/dashboard/MetricCard";
import { DeliverablesBoard } from "@/components/deliverables/DeliverablesBoard";

const COMPLETED_STAGES = new Set(["completion", "rating"]);

export default async function CreatorDeliverablesPage() {
  const profile = await getCurrentProfile();
  const groups = await getCreatorDeliverableGroups(profile.id);

  const brandCount = new Set(groups.map((g) => g.brandId)).size;
  const pendingCount = groups.filter((g) => !COMPLETED_STAGES.has(g.stage)).length;
  const completedCount = groups.filter((g) => COMPLETED_STAGES.has(g.stage)).length;

  return (
    <div>
      <PageHeader
        title="Deliverables Management"
        sub="Overview of all completed and pending deliverables across active brand campaigns."
        actions={<span className="badge badge-success">Escrow Vault Active</span>}
      />

      <div className="grid grid-3 gap-16 mb-16">
        <MetricCard label="Total Brand Campaigns" value={`${brandCount} Brands`} icon="checkCircle" />
        <MetricCard label="Pending Campaigns" value={`${pendingCount} Pending`} icon="clock" />
        <MetricCard label="Completed Campaigns" value={`${completedCount} Completed`} icon="checkCircle" />
      </div>

      <DeliverablesBoard groups={groups} country={profile.country} />
    </div>
  );
}
