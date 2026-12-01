import { getCurrentProfile } from "@/lib/auth/require-role";
import { isAgencyPortal } from "@/lib/portal";
import { PageHeader } from "@/components/ui/PageHeader";
import { GrDashboard } from "@/components/google-reviews/GrDashboard";
import { getGrConnection, getGrLocations, getGrReviews, getGrSettings, nowMs } from "@/lib/google-reviews/data";

// Google Reviews → Dashboard.
export default async function GoogleReviewsDashboard() {
  const profile = await getCurrentProfile();
  const [settings, conn, locations, reviews, agency] = await Promise.all([getGrSettings(profile.id), getGrConnection(profile.id), getGrLocations(profile.id), getGrReviews(profile.id), isAgencyPortal()]);
  return (
    <>
      <PageHeader title="Google Reviews" sub="Your Google rating, reviews and replies for every location, with AI help." />
      <GrDashboard settings={settings} conn={conn} locations={locations} reviews={reviews} now={nowMs()} agency={agency} />
    </>
  );
}
