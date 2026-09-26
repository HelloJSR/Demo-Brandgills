import { getCurrentProfile } from "@/lib/auth/require-role";
import { getDeliverableGroups } from "@/lib/deliverables-data";
import { PageHeader } from "@/components/ui/PageHeader";
import { DeliverablesBoard } from "@/components/deliverables/DeliverablesBoard";

export default async function CreatorDeliverablesPage() {
  const profile = await getCurrentProfile();
  const groups = await getDeliverableGroups(profile.id, "creator");

  return (
    <div>
      <PageHeader title="Deliverables" sub="Everything you owe brands — submit, revise and track payouts." />
      <DeliverablesBoard groups={groups} country={profile.country} basePath="/creator/collaborations" partyLabel="Brand" viewerRole="creator" />
    </div>
  );
}
