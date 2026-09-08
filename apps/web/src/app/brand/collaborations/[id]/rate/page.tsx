import Link from "next/link";
import { notFound } from "next/navigation";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { getCollaborationDetail } from "@/lib/collaboration-data";
import { PageHeader } from "@/components/ui/PageHeader";
import { Icon } from "@/components/icons/Icon";
import { RateForm } from "@/components/collaboration/RateForm";

export default async function BrandRateCollaborationPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const profile = await getCurrentProfile();
  const collab = await getCollaborationDetail(id, profile.id);
  if (!collab || collab.brand_id !== profile.id) notFound();

  const creatorName = collab.creator?.full_name || collab.creator?.username || "the creator";

  return (
    <div>
      <div className="breadcrumb">
        <Link className="bc-link" href={`/brand/collaborations/${id}`} prefetch={false}>
          {creatorName}
        </Link>
        <Icon name="chevronRight" size={11} />
        <span>Rate Collaboration</span>
      </div>
      <PageHeader title="Rate This Collaboration" sub={`Your feedback on working with ${creatorName}.`} />
      <RateForm collaborationId={id} otherPartyName={creatorName} />
    </div>
  );
}
