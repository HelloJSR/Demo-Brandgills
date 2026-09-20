import { getCurrentProfile } from "@/lib/auth/require-role";
import { getAgreements } from "@/lib/agreement-data";
import { PageHeader } from "@/components/ui/PageHeader";
import { AgreementsBoard } from "@/components/agreements/AgreementsBoard";

export default async function BrandAgreementsPage() {
  const profile = await getCurrentProfile();
  const agreements = await getAgreements(profile.id, "brand");

  return (
    <div>
      <PageHeader title="Agreements" sub="Every contract generated from a finalized negotiation, in one place." />
      <AgreementsBoard agreements={agreements} country={profile.country} basePath="/brand/agreements" partyLabel="Creator" />
    </div>
  );
}
