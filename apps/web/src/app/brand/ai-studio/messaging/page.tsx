import "../../../whatsapp-suite.css";
import "../../../content-studio-emails.css";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { currentWorkspaceRole } from "@/lib/workspace";
import { isAgencyPortal } from "@/lib/portal";
import { toAgencyPath } from "@/lib/portal-path";
import { AI_MARKETING_LIVE } from "@/lib/ai-marketing";
import { getStudioMessages } from "@/lib/content-studio/messages";
import { StudioMessages } from "@/components/content-studio/StudioMessages";

// Brand → AI Content Studio → Messaging: the brand's WhatsApp message templates (the
// same ones WhatsApp Campaigns uses), with tags, search, grid / list and WhatsApp's own
// template editor.
export default async function StudioMessagingPage() {
  const [profile, role, agency] = await Promise.all([getCurrentProfile(), currentWorkspaceRole(), isAgencyPortal()]);
  const brandName = profile.business_name || profile.full_name || "Your brand";
  const data = await getStudioMessages(profile.id, brandName);
  const campaignPath = "/brand/marketing/whatsapp/campaigns/new";
  return (
    <StudioMessages
      messages={data.messages}
      contacts={data.contacts}
      missing={data.missing}
      live={data.live}
      canEdit={role !== "viewer"}
      isDev={process.env.NODE_ENV !== "production"}
      businessName={data.businessName}
      campaignHref={AI_MARKETING_LIVE ? (agency ? toAgencyPath(campaignPath) : campaignPath) : null}
    />
  );
}
