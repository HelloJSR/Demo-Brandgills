import { getCurrentProfile } from "@/lib/auth/require-role";
import { getAgreements } from "@/lib/agreement-data";
import { PageHeader } from "@/components/ui/PageHeader";
import { AgreementsBoard } from "@/components/agreements/AgreementsBoard";

export default async function CreatorAgreementsPage() {
  const profile = await getCurrentProfile();
  const agreements = await getAgreements(profile.id, "creator");

  return (
    <div>
      <PageHeader title="Agreements" sub="Every contract generated from an accepted negotiation, in one place." />
      <AgreementsBoard agreements={agreements} country={profile.country} basePath="/creator/agreements" partyLabel="Brand" />
    </div>
  );
}
