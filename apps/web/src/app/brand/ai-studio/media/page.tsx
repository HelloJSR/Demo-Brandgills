import "../../../media-studio.css";
import { redirect } from "next/navigation";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { isAgencyPortal } from "@/lib/portal";
import { toAgencyPath } from "@/lib/portal-path";
import { getPlatformSettings } from "@/lib/platform-settings";
import { getAiAllowance, getAiHistory, studioTools } from "@/lib/ai-studio";
import { effectiveAccess } from "@/lib/plan-access";
import { MediaStudio } from "@/components/ai/MediaStudio";
import { AI_TOOLS_LIVE } from "@/lib/ai-launch";

// Brand → AI Content Studio → Media Studio: create videos and images with the studio's
// AI tools. ?mode=video|image picks the tab (the Video / Image buttons on AI home link here).
export default async function MediaStudioPage({ searchParams }: { searchParams: Promise<{ mode?: string }> }) {
  if (!AI_TOOLS_LIVE) redirect((await isAgencyPortal()) ? toAgencyPath("/brand/ai-studio") : "/brand/ai-studio");
  const [{ mode }, profile, settings, agency] = await Promise.all([searchParams, getCurrentProfile(), getPlatformSettings(), isAgencyPortal()]);
  const [allowance, history, plan] = await Promise.all([getAiAllowance(profile, settings), getAiHistory(profile.id, 80), effectiveAccess(profile.id)]);
  return (
    <MediaStudio
      brandName={profile.business_name || profile.full_name || "your brand"}
      credits={profile.credits ?? 0}
      initialMode={mode === "image" ? "image" : "video"}
      tools={studioTools("brand", settings, plan)}
      history={history}
      allowance={allowance}
      walletHref={agency ? toAgencyPath("/brand/wallet") : "/brand/wallet"}
    />
  );
}
