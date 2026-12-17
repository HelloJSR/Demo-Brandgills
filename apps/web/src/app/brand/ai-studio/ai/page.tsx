import "../../../ai-hub.css";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { isAgencyPortal } from "@/lib/portal";
import { toAgencyPath } from "@/lib/portal-path";
import { getPlatformSettings } from "@/lib/platform-settings";
import { getAiAllowance, getAiHistory, getAiMedia, getAiUsage, getBrandVoice, studioTools } from "@/lib/ai-studio";
import { AiHub, type AiPick } from "@/components/ai/AiHub";
import { effectiveAccess } from "@/lib/plan-access";
import { getBrandPrefs, getDiscoverableCreators } from "@/lib/discovery-data";
import { getRecommendations } from "@/lib/discovery-types";
import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import { AI_TOOLS_LIVE } from "@/lib/ai-launch";

const TABS = ["home", "create", "plan", "library", "usage"] as const;

// Brand → AI Content Studio → AI Tools: home, create, campaign assistant, library and
// usage (write, design and plan with AI; design: public/zz-ai-studio.html). The studio
// layout around it (Access Control gate) stays; its calendar header steps aside here.
export default async function AiStudioPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  // AI isn't launched yet (lib/ai-launch.ts): the studio opens on its calendar instead.
  if (!AI_TOOLS_LIVE) redirect((await isAgencyPortal()) ? toAgencyPath("/brand/ai-studio") : "/brand/ai-studio");
  const [{ tab }, profile, settings, agency] = await Promise.all([searchParams, getCurrentProfile(), getPlatformSettings(), isAgencyPortal()]);
  const supabase = await createClient();
  const [allowance, history, media, plan, usage, voice, picks, { data: bp }] = await Promise.all([
    getAiAllowance(profile, settings),
    getAiHistory(profile.id, 80),
    getAiMedia(profile.id),
    effectiveAccess(profile.id),
    getAiUsage(profile.id, 30),
    getBrandVoice(profile.id),
    creatorPicks(profile.id),
    supabase.from("brand_profiles").select("*").eq("profile_id", profile.id).maybeSingle(),
  ]);
  const initialTab = (TABS as readonly string[]).includes(tab ?? "") ? (tab as (typeof TABS)[number]) : "home";
  return (
    <AiHub
      tools={studioTools("brand", settings, plan)}
      allowance={allowance}
      credits={profile.credits ?? 0}
      history={history}
      media={media}
      usage={usage}
      voice={voice}
      picks={picks}
      brandName={profile.business_name || profile.full_name || "Your brand"}
      logoUrl={((bp as Record<string, unknown> | null)?.logo_url as string | null | undefined) ?? null}
      planName={profile.membership_plan ?? null}
      walletHref={agency ? toAgencyPath("/brand/wallet") : "/brand/wallet"}
      initialTab={initialTab}
      accountId={profile.id}
    />
  );
}

// The creators Discovery recommends for this brand's campaigns (same ranking as Discovery).
async function creatorPicks(brandId: string): Promise<AiPick[]> {
  try {
    const [creators, prefs] = await Promise.all([getDiscoverableCreators(brandId), getBrandPrefs(brandId)]);
    return getRecommendations(creators, prefs, 3).map((c) => ({
      id: c.id,
      name: c.full_name || "Creator",
      avatar: c.avatar_url,
      location: c.location,
      niche: c.categories.slice(0, 2).join(", "),
      platform: c.primaryPlatform,
      followers: c.followers,
      engagement: c.engagement,
      rating: c.rating,
      ratingCount: c.ratingCount,
      verified: c.verified,
      score: c.matchScore,
      reason: c.reason,
    }));
  } catch {
    return [];
  }
}
