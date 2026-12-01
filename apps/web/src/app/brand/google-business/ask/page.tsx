import { getCurrentProfile } from "@/lib/auth/require-role";
import { currentWorkspaceRole } from "@/lib/workspace";
import { siteUrl } from "@/lib/email-template";
import { PageHeader } from "@/components/ui/PageHeader";
import { GrAsk } from "@/components/google-reviews/GrAsk";
import { getAudienceSizes, getGrLocations, getGrRequests, nowMs } from "@/lib/google-reviews/data";

// Google Reviews → Ask for reviews: a message to recent customers with the review page link.
export default async function GoogleReviewsAsk() {
  const profile = await getCurrentProfile();
  const [locations, requests, sizes, role] = await Promise.all([getGrLocations(profile.id), getGrRequests(profile.id), getAudienceSizes(profile.id, nowMs()), currentWorkspaceRole()]);
  return (
    <div className="gr">
      <PageHeader title="Ask for reviews" sub="Send recent customers a friendly message with your review link." />
      <GrAsk
        brand={profile.business_name || profile.full_name || "Your brand"}
        locations={locations.filter((l) => l.active).map((l) => ({ id: l.id, title: l.title }))}
        requests={requests}
        sizes={sizes}
        site={siteUrl()}
        canEdit={role !== "viewer"}
        now={nowMs()}
      />
    </div>
  );
}
