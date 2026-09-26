import { getCurrentProfile } from "@/lib/auth/require-role";
import { getDeliverableGroups } from "@/lib/deliverables-data";
import { PageHeader } from "@/components/ui/PageHeader";
import { DeliverablesBoard } from "@/components/deliverables/DeliverablesBoard";

export default async function BrandDeliverablesPage() {
  const profile = await getCurrentProfile();
  const groups = await getDeliverableGroups(profile.id, "brand");

  return (
    <div>
      <PageHeader title="Deliverables" sub="Review creator submissions and track every collaboration's progress." />
      <DeliverablesBoard groups={groups} country={profile.country} basePath="/brand/collaborations" partyLabel="Creator" viewerRole="brand" />
    </div>
  );
}
