import { notFound } from "next/navigation";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { getCollaborationDetail } from "@/lib/collaboration-data";
import { getCommissionPctForCollaboration } from "@/lib/platform-settings";
import { CollaborationDetail } from "@/components/collaboration/CollaborationDetail";

export default async function CreatorCollaborationDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const profile = await getCurrentProfile();
  const collab = await getCollaborationDetail(id, profile.id);
  if (!collab) notFound();
  const feePct = await getCommissionPctForCollaboration(collab.id);

  return <CollaborationDetail collab={collab} viewerId={profile.id} viewerRole="creator" currencyCountry={profile.country} feePct={feePct} />;
}
