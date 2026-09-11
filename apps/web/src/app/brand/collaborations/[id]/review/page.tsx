import Link from "next/link";
import { notFound } from "next/navigation";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { getCollaborationDetail } from "@/lib/collaboration-data";
import { PageHeader } from "@/components/ui/PageHeader";
import { Icon } from "@/components/icons/Icon";
import { ReviewDeliverableForm } from "@/components/collaboration/ReviewDeliverableForm";

export default async function ReviewDeliverablePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const profile = await getCurrentProfile();
  const collab = await getCollaborationDetail(id, profile.id);
  if (!collab || collab.brand_id !== profile.id) notFound();

  const latest = collab.deliverables[0];
  if (!latest) notFound();

  const creatorName = collab.creator?.full_name || collab.creator?.username || "the creator";

  return (
    <div className="form-page-centered">
      <div className="breadcrumb">
        <Link prefetch={false} className="bc-link" href={`/brand/collaborations/${id}`}>
          {creatorName}
        </Link>
        <Icon name="chevronRight" size={11} />
        <span>Review Submission</span>
      </div>
      <PageHeader
        title="Review Submission"
        sub={`Approve ${creatorName}'s content, or send it back with feedback.`}
        actions={
          <Link prefetch={false} href={`/brand/collaborations/${id}`} className="btn btn-secondary">
            <Icon name="close" size={15} /> Cancel
          </Link>
        }
      />
      <ReviewDeliverableForm deliverable={latest} collaborationId={id} />
    </div>
  );
}
