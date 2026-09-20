import Link from "next/link";
import { notFound } from "next/navigation";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { getCollaborationDetail } from "@/lib/collaboration-data";
import { PageHeader } from "@/components/ui/PageHeader";
import { Icon } from "@/components/icons/Icon";
import { DeliverableSubmitSection } from "@/components/collaboration/DeliverableSubmitSection";

// Turns the agreement's deliverables summary — e.g. "Reel (Reel Duration:
// 30 Seconds, Number of Reels Required: 1); Photo Post (...)" — into just
// the type names, so the submit form can offer them as real pre-filled
// options instead of the creator re-typing what was already agreed. Any
// free-form notes appended after a blank line (from the original brief)
// are ignored — only the structured "Format (...); Format (...)" part.
function parseDeliverableTypes(deliverablesText: string | null): string[] {
  if (!deliverablesText) return [];
  const structuredPart = deliverablesText.split("\n\n")[0];
  return structuredPart
    .split(";")
    .map((seg) => seg.split("(")[0].trim())
    .filter(Boolean);
}

export default async function SubmitDeliverablePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const profile = await getCurrentProfile();
  const collab = await getCollaborationDetail(id, profile.id);
  if (!collab || collab.creator_id !== profile.id) notFound();

  const brandName = collab.brand?.business_name || collab.brand?.full_name || "the brand";
  const expectedTypes = parseDeliverableTypes(collab.agreement?.deliverables_text ?? null);

  return (
    <div className="form-page-centered">
      <div className="breadcrumb">
        <Link className="bc-link" href={`/creator/collaborations/${id}`}>
          {brandName}
        </Link>
        <Icon name="chevronRight" size={11} />
        <span>Submit Deliverable</span>
      </div>
      <PageHeader
        title="Submit Deliverable"
        sub={`Send your finished content to ${brandName} for review.`}
        actions={
          <Link href={`/creator/collaborations/${id}`} className="btn btn-secondary">
            <Icon name="close" size={15} /> Cancel
          </Link>
        }
      />
      <DeliverableSubmitSection collaborationId={id} expectedTypes={expectedTypes} existingDeliverables={collab.deliverables} />
    </div>
  );
}
