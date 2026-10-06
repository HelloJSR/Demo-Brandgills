import { getCurrentProfile } from "@/lib/auth/require-role";
import { getPlatformSettings } from "@/lib/platform-settings";
import { getAiAllowance, getAiHistory, portalOf, studioTools } from "@/lib/ai-studio";
import { AiStudio } from "@/components/ai/AiStudio";
import { activePlanAccess } from "@/lib/plan-access";

export default async function AiStudioPage() {
  const profile = await getCurrentProfile();
  const settings = await getPlatformSettings();
  const portal = portalOf(profile);
  const [allowance, history, plan] = await Promise.all([getAiAllowance(profile, settings), getAiHistory(profile.id), activePlanAccess(profile.id)]);
  return (
    <AiStudio
      tools={studioTools(portal, settings, plan)}
      allowance={allowance}
      credits={profile.credits ?? 0}
      history={history}
      walletHref={`/${portal}/wallet`}
    />
  );
}
