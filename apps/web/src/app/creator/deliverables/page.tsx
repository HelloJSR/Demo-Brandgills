import { getCurrentProfile } from "@/lib/auth/require-role";
import { getDeliverableGroups } from "@/lib/deliverables-data";
import { PageHeader } from "@/components/ui/PageHeader";
import { MetricCard } from "@/components/dashboard/MetricCard";
import { DeliverablesBoard } from "@/components/deliverables/DeliverablesBoard";

const COMPLETED_STAGES = new Set(["completion", "rating"]);

export default async function CreatorDeliverablesPage() {
  const profile = await getCurrentProfile();
  const groups = await getDeliverableGroups(profile.id, "creator");

  const brandCount = new Set(groups.map((g) => g.otherPartyId)).size;
  const pendingCount = groups.filter((g) => !COMPLETED_STAGES.has(g.stage)).length;
  const completedCount = groups.filter((g) => COMPLETED_STAGES.has(g.stage)).length;

  return (
    <div>
      <PageHeader
        title="Deliverables Management"
        sub="Overview of all completed and pending deliverables across active brand collaborations."
        actions={<span className="badge badge-success">Escrow Vault Active</span>}
      />

      <div className="grid grid-3 gap-16 mb-16">
        <MetricCard label="Total Brand Collaborations" value={`${brandCount} Brands`} icon="checkCircle" />
        <MetricCard label="Pending Collaborations" value={`${pendingCount} Pending`} icon="clock" />
        <MetricCard label="Completed Collaborations" value={`${completedCount} Completed`} icon="checkCircle" />
      </div>

      <DeliverablesBoard groups={groups} country={profile.country} basePath="/creator/collaborations" partyLabel="Brand" viewerRole="creator" />
    </div>
  );
}
