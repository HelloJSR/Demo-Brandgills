import Link from "next/link";
import { notFound } from "next/navigation";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { getCollaborationDetail } from "@/lib/collaboration-data";
import { PageHeader } from "@/components/ui/PageHeader";
import { Icon } from "@/components/icons/Icon";
import { ReviewDeliverableForm } from "@/components/collaboration/ReviewDeliverableForm";
import { parseDeliverableTypes } from "@/lib/deliverables";

export default async function ReviewDeliverablePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const profile = await getCurrentProfile();
  const collab = await getCollaborationDetail(id, profile.id);
  if (!collab || collab.brand_id !== profile.id) notFound();
  if (!collab.deliverables.length) notFound();

  const creatorName = collab.creator?.full_name || collab.creator?.username || "the creator";
  const expectedTypes = parseDeliverableTypes(collab.agreement?.deliverables_text ?? null);
  const submittedTypes = new Set(collab.deliverables.map((d) => d.type));
  const pendingTypes = expectedTypes.filter((t) => !submittedTypes.has(t));

  return (
    <div className="form-page-centered">
      <div className="breadcrumb">
        <Link className="bc-link" href={`/brand/collaborations/${id}`}>
          {creatorName}
        </Link>
        <Icon name="chevronRight" size={11} />
        <span>Review Submission</span>
      </div>
      <PageHeader
        title="Review Submission"
        sub={`Approve ${creatorName}'s content, or send it back with feedback.`}
        actions={
          <Link href={`/brand/collaborations/${id}`} className="btn btn-secondary">
            <Icon name="close" size={15} /> Cancel
          </Link>
        }
      />

      {collab.deliverables.map((d) => (
        <ReviewDeliverableForm key={d.id} deliverable={d} />
      ))}

      {pendingTypes.map((t) => (
        <div className="deliverable-box deliverable-box-pending" key={t}>
          <div className="deliverable-box-header">
            <span className="deliverable-box-type">{t}</span>
            <span className="badge badge-neutral">Not Submitted Yet</span>
          </div>
          <p className="text-sm text-muted" style={{ margin: 0 }}>
            {creatorName} hasn&apos;t submitted this deliverable yet.
          </p>
        </div>
      ))}
    </div>
  );
}
