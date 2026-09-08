import { notFound } from "next/navigation";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { getCollaborationDetail } from "@/lib/collaboration-data";
import { CollaborationDetail } from "@/components/collaboration/CollaborationDetail";

export default async function BrandCollaborationDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const profile = await getCurrentProfile();
  const collab = await getCollaborationDetail(id, profile.id);
  if (!collab) notFound();

  return <CollaborationDetail collab={collab} viewerId={profile.id} viewerRole="brand" currencyCountry={profile.country} />;
}
