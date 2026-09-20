import { notFound } from "next/navigation";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { getAgreementDetail } from "@/lib/agreement-data";
import { AgreementDetailView } from "@/components/agreements/AgreementDetailView";

export default async function CreatorAgreementDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const profile = await getCurrentProfile();
  const agr = await getAgreementDetail(id, profile.id);
  if (!agr) notFound();

  return <AgreementDetailView agr={agr} viewerId={profile.id} basePath="/creator" country={profile.country} />;
}
