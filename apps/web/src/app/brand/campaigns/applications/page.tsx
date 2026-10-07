import { getCurrentProfile } from "@/lib/auth/require-role";
import { getBrandApplications, getApplicantProfiles, getApplicationFitTags } from "@/lib/application-data";
import { PageHeader } from "@/components/ui/PageHeader";
import { EmptyState } from "@/components/ui/EmptyState";
import { Icon } from "@/components/icons/Icon";
import { ApplicationsBoard, type ApplicationCardData } from "@/components/campaigns/ApplicationsBoard";
import { getAccessRule } from "@/lib/access";
import { accessCost } from "@brandgills/shared";

export default async function BrandApplicationsPage() {
  const profile = await getCurrentProfile();
  const applications = await getBrandApplications(profile.id);
  const creatorIds = Array.from(new Set(applications.map((a) => a.creator_id)));
  const [applicantById, tagsByApplicationId] = await Promise.all([
    getApplicantProfiles(profile.id, creatorIds),
    getApplicationFitTags(profile.id, applications),
  ]);

  // What approving costs when the creator is still hidden: the unlock price on this brand's plan.
  const unlockCost = accessCost(await getAccessRule("creator_profile", profile.id));
  const pending = applications.filter((a) => a.status === "applied" || a.status === "under_review");
  const reviewed = applications.filter((a) => a.status !== "applied" && a.status !== "under_review");

  const rows: ApplicationCardData[] = applications.map((a) => {
    const applicant = applicantById.get(a.creator_id);
    return {
      id: a.id,
      creatorId: a.creator_id,
      creatorName: applicant?.fullName || applicant?.username || "Creator",
      nameLocked: applicant?.nameLocked ?? false,
      unlockCost: applicant?.nameLocked ? unlockCost : 0,
      campaignTitle: a.campaign.title,
      quote: a.quote,
      notes: a.notes,
      status: a.status,
      appliedAtISO: a.applied_at,
      avatarUrl: applicant?.avatarUrl ?? null,
      verified: applicant?.verified ?? false,
      profileHref: applicant?.unlocked ? `/brand/discovery/${a.creator_id}` : null,
      collaborationId: a.collaboration_id,
      tags: tagsByApplicationId.get(a.id) ?? [],
    };
  });

  return (
    <div>
      <PageHeader
        title="Creators Applications"
        sub="Review direct applications and pitches submitted against your campaign briefs."
        actions={
          applications.length > 0 ? (
            <div className="app-stats-row">
              <div className="app-stat-pill">
                <span className="app-stat-icon">
                  <Icon name="users" size={16} />
                </span>
                <span>
                  <b>{pending.length} Pending</b>
                  <br />
                  Application{pending.length === 1 ? "" : "s"}
                </span>
              </div>
              <div className="app-stat-pill">
                <span className="app-stat-icon success">
                  <Icon name="checkCircle" size={16} />
                </span>
                <span>
                  <b>{reviewed.length} Reviewed</b>
                  <br />
                  Application{reviewed.length === 1 ? "" : "s"}
                </span>
              </div>
            </div>
          ) : undefined
        }
      />

      {applications.length > 0 ? (
        <ApplicationsBoard rows={rows} country={profile.country} />
      ) : (
        <div className="card">
          <EmptyState
            icon="users"
            title="No applications yet"
            desc="Applications to your campaign briefs will show up here for you to approve or reject."
            compact
          />
        </div>
      )}
    </div>
  );
}
