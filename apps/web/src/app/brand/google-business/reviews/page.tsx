import { getCurrentProfile } from "@/lib/auth/require-role";
import { currentWorkspaceRole } from "@/lib/workspace";
import { PageHeader } from "@/components/ui/PageHeader";
import { GrInbox } from "@/components/google-reviews/GrInbox";
import { getGrConnection, getGrLocations, getGrReviews, getGrSettings, nowMs } from "@/lib/google-reviews/data";

// Google Reviews → Reviews: every review, with AI replies.
export default async function GoogleReviewsInbox({ searchParams }: { searchParams: Promise<{ f?: string; r?: string; loc?: string }> }) {
  const sp = await searchParams;
  const profile = await getCurrentProfile();
  const [settings, conn, locations, reviews, role] = await Promise.all([getGrSettings(profile.id), getGrConnection(profile.id), getGrLocations(profile.id), getGrReviews(profile.id), currentWorkspaceRole()]);
  return (
    <div className="gr">
      <PageHeader title="Reviews" sub="Read and reply to every Google review." />
      <GrInbox
        reviews={reviews}
        locations={locations.map((l) => ({ id: l.id, title: l.title }))}
        keywords={settings.keywords}
        connected={conn?.status === "connected"}
        canEdit={role !== "viewer"}
        now={nowMs()}
        initial={{ filter: sp.f ?? "all", review: sp.r ?? null, location: sp.loc ?? "" }}
      />
    </div>
  );
}
