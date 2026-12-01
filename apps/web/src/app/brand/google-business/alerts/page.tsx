import { getCurrentProfile } from "@/lib/auth/require-role";
import { currentWorkspaceRole } from "@/lib/workspace";
import { PageHeader } from "@/components/ui/PageHeader";
import { GrAlerts } from "@/components/google-reviews/GrAlerts";
import { getGrFeedback, getGrLocations, getGrReviews, getGrSettings, nowMs } from "@/lib/google-reviews/data";
import { isAlert } from "@/lib/google-reviews/types";

// Google Reviews → Alerts: negative reviews to act on, and private notes from the review page.
export default async function GoogleReviewsAlerts() {
  const profile = await getCurrentProfile();
  const [settings, locations, reviews, feedback, role] = await Promise.all([getGrSettings(profile.id), getGrLocations(profile.id), getGrReviews(profile.id), getGrFeedback(profile.id), currentWorkspaceRole()]);
  const locName = Object.fromEntries(locations.map((l) => [l.id, l.title]));
  const alerts = reviews.filter((r) => isAlert(r, settings)).slice(0, 100);
  return (
    <div className="gr">
      <PageHeader title="Alerts" sub="Negative reviews reach you straight away, so you can reply first." />
      <GrAlerts settings={settings} alerts={alerts} feedback={feedback} locName={locName} canEdit={role !== "viewer"} now={nowMs()} />
    </div>
  );
}
