import Link from "next/link";
import { notFound } from "next/navigation";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { getCollaborationDetail } from "@/lib/collaboration-data";
import { PageHeader } from "@/components/ui/PageHeader";
import { Icon } from "@/components/icons/Icon";
import { SubmitDeliverableForm } from "@/components/collaboration/SubmitDeliverableForm";

export default async function SubmitDeliverablePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const profile = await getCurrentProfile();
  const collab = await getCollaborationDetail(id, profile.id);
  if (!collab || collab.creator_id !== profile.id) notFound();

  const brandName = collab.brand?.business_name || collab.brand?.full_name || "the brand";

  return (
    <div className="form-page-centered">
      <div className="breadcrumb">
        <Link prefetch={false} className="bc-link" href={`/creator/collaborations/${id}`}>
          {brandName}
        </Link>
        <Icon name="chevronRight" size={11} />
        <span>Submit Deliverable</span>
      </div>
      <PageHeader
        title="Submit Deliverable"
        sub={`Send your finished content to ${brandName} for review.`}
        actions={
          <Link prefetch={false} href={`/creator/collaborations/${id}`} className="btn btn-secondary">
            <Icon name="close" size={15} /> Cancel
          </Link>
        }
      />
      <SubmitDeliverableForm collaborationId={id} />
    </div>
  );
}
