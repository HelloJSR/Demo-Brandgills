import { getCurrentProfile } from "@/lib/auth/require-role";
import { currentWorkspaceRole } from "@/lib/workspace";
import { isAgencyPortal } from "@/lib/portal";
import { toAgencyPath } from "@/lib/portal-path";
import { AI_MARKETING_LIVE } from "@/lib/ai-marketing";
import { getPlatformSettings } from "@/lib/platform-settings";
import { aiAvailability } from "@/lib/ai";
import { getContentCalendar } from "@/lib/content-studio/data";
import { getStudioCounts } from "@/lib/content-studio/counts";
import { ContentCalendar } from "@/components/content-studio/ContentCalendar";

// Brand → AI Content Studio: the Content Calendar. Shows the brand's campaign plan
// (content_campaigns) and, once Marketing Automation is open, its real WhatsApp and
// Email campaigns too. Design: public/zz-content-studio-v2.html.
export default async function AiStudioPage() {
  const [profile, role, agency, settings] = await Promise.all([getCurrentProfile(), currentWorkspaceRole(), isAgencyPortal(), getPlatformSettings()]);
  const href = (p: string) => (agency ? toAgencyPath(p) : p);
  const [{ items, plannerMissing }, counts] = await Promise.all([getContentCalendar(profile.id, { suites: AI_MARKETING_LIVE, href }), getStudioCounts(profile.id)]);
  return (
    <ContentCalendar
      initialItems={items}
      canEdit={role !== "viewer"}
      plannerMissing={plannerMissing}
      isDev={process.env.NODE_ENV !== "production"}
      suiteLinks={AI_MARKETING_LIVE ? { whatsapp: href("/brand/marketing/whatsapp/campaigns/new"), email: href("/brand/marketing/email/campaigns/new") } : null}
      audience={counts.customers + counts.contacts}
      aiEnabled={aiAvailability(settings, "text").ok}
    />
  );
}
