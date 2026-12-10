import { getCurrentProfile } from "@/lib/auth/require-role";
import { currentWorkspaceRole } from "@/lib/workspace";
import { siteUrl } from "@/lib/email-template";
import { googleConfigured } from "@/lib/google-reviews/google";
import { PageHeader } from "@/components/ui/PageHeader";
import { GrLocations } from "@/components/google-reviews/GrLocations";
import { getGrConnection, getGrLocations, getGrReviews, nowMs } from "@/lib/google-reviews/data";

// Google Reviews → Locations & QR: the Google connection, each location's review link and its printable poster.
export default async function GoogleReviewsLocations({ searchParams }: { searchParams: Promise<{ google?: string }> }) {
  const sp = await searchParams;
  const profile = await getCurrentProfile();
  const [conn, locations, reviews, role] = await Promise.all([getGrConnection(profile.id), getGrLocations(profile.id), getGrReviews(profile.id), currentWorkspaceRole()]);
  const counts: Record<string, number> = {};
  for (const r of reviews) counts[r.location_id] = (counts[r.location_id] ?? 0) + 1;
  return (
    <div className="gr">
      <PageHeader title="Locations & QR" sub="Connect Google, and print a review QR for every location." />
      <GrLocations
        brand={profile.business_name || profile.full_name || "Your brand"}
        conn={conn}
        configured={googleConfigured()}
        locations={locations}
        counts={counts}
        site={siteUrl()}
        canEdit={role !== "viewer"}
        notice={sp.google ?? null}
        now={nowMs()}
      />
    </div>
  );
}
