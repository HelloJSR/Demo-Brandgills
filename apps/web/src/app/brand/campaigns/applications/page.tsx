import { getCurrentProfile } from "@/lib/auth/require-role";
import { getBrandApplications } from "@/lib/application-data";
import { getPublicProfilesByIds } from "@/lib/collaboration-data";
import { PageHeader } from "@/components/ui/PageHeader";
import { EmptyState } from "@/components/ui/EmptyState";
import { ApplicationReviewRow } from "@/components/campaigns/ApplicationReviewRow";
import { fmtDate } from "@/lib/format";

export default async function BrandApplicationsPage() {
  const profile = await getCurrentProfile();
  const applications = await getBrandApplications(profile.id);
  const creatorIds = Array.from(new Set(applications.map((a) => a.creator_id)));
  const creatorById = await getPublicProfilesByIds(creatorIds);

  const pending = applications.filter((a) => a.status === "applied" || a.status === "under_review");
  const reviewed = applications.filter((a) => a.status !== "applied" && a.status !== "under_review");

  return (
    <div>
      <PageHeader title="Creators Applications" sub="Review direct applications and pitches submitted against your campaign briefs." />

      <div className="card mb-16">
        <div className="card-header">
          <h3>Pending Review ({pending.length})</h3>
        </div>
        {pending.length === 0 ? (
          <EmptyState icon="users" title="No pending applications" desc="Applications to your campaign briefs will show up here for you to approve or reject." compact />
        ) : (
          pending.map((a) => {
            const creator = creatorById.get(a.creator_id);
            return (
              <ApplicationReviewRow
                key={a.id}
                applicationId={a.id}
                creatorName={creator?.full_name || creator?.username || "Creator"}
                campaignTitle={a.campaign.title}
                quote={a.quote ? String(a.quote) : null}
                notes={a.notes}
                status={a.status}
                appliedAt={fmtDate(a.applied_at)}
              />
            );
          })
        )}
      </div>

      {reviewed.length > 0 && (
        <div className="card">
          <div className="card-header">
            <h3>Reviewed</h3>
          </div>
          {reviewed.map((a) => {
            const creator = creatorById.get(a.creator_id);
            return (
              <ApplicationReviewRow
                key={a.id}
                applicationId={a.id}
                creatorName={creator?.full_name || creator?.username || "Creator"}
                campaignTitle={a.campaign.title}
                quote={a.quote ? String(a.quote) : null}
                notes={a.notes}
                status={a.status}
                appliedAt={fmtDate(a.applied_at)}
              />
            );
          })}
        </div>
      )}
    </div>
  );
}
