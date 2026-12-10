import { redirect } from "next/navigation";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { AI_TOOLS_LIVE } from "@/lib/ai-launch";
import { currentWorkspaceRole } from "@/lib/workspace";
import { PageHeader } from "@/components/ui/PageHeader";
import { GrAutoReply } from "@/components/google-reviews/GrAutoReply";
import { getGrConnection, getGrLocations, getGrReviews, getGrSettings, nowMs } from "@/lib/google-reviews/data";

// Google Reviews → AI auto-reply: the rules, the reply style and the drafts waiting for approval.
export default async function GoogleReviewsAutoReply() {
  // AI isn't launched yet (lib/ai-launch.ts).
  if (!AI_TOOLS_LIVE) redirect("/brand/google-business");
  const profile = await getCurrentProfile();
  const [settings, conn, locations, reviews, role] = await Promise.all([getGrSettings(profile.id), getGrConnection(profile.id), getGrLocations(profile.id), getGrReviews(profile.id), currentWorkspaceRole()]);
  const locName = new Map(locations.map((l) => [l.id, l.title]));
  const now = nowMs();
  const auto30 = reviews.filter((r) => r.reply_source === "auto" && r.replied_at && now - new Date(r.replied_at).getTime() <= 30 * 86400000).length;
  return (
    <div className="gr">
      <PageHeader title="AI auto-reply" sub="Choose what AI does with each kind of review." />
      <GrAutoReply
        settings={settings}
        brand={profile.business_name || profile.full_name || "Your brand"}
        queue={reviews.filter((r) => !r.reply && r.draft).map((r) => ({ ...r, location: locName.get(r.location_id) ?? "" }))}
        connected={conn?.status === "connected"}
        canEdit={role !== "viewer"}
        autoCount={auto30}
        now={now}
      />
    </div>
  );
}
