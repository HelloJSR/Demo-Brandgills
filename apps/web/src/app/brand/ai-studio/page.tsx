import { getCurrentProfile } from "@/lib/auth/require-role";
import { getPlatformSettings } from "@/lib/platform-settings";
import { getAiAllowance, getAiHistory, portalOf, studioTools } from "@/lib/ai-studio";
import { AiStudio } from "@/components/ai/AiStudio";

export default async function AiStudioPage() {
  const profile = await getCurrentProfile();
  const settings = await getPlatformSettings();
  const portal = portalOf(profile);
  const [allowance, history] = await Promise.all([getAiAllowance(profile, settings), getAiHistory(profile.id)]);
  return (
    <AiStudio
      tools={studioTools(portal, settings)}
      allowance={allowance}
      credits={profile.credits ?? 0}
      history={history}
      walletHref={`/${portal}/wallet`}
    />
  );
}
