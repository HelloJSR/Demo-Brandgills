import "../../../../content-studio-emails.css";
import "../../../../whatsapp-suite.css";
import "../../../../campaign-wizard.css";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { currentWorkspaceRole } from "@/lib/workspace";
import { isAgencyPortal } from "@/lib/portal";
import { toAgencyPath } from "@/lib/portal-path";
import { getCampaignWizardData } from "@/lib/content-studio/campaign-wizard";
import { CampaignWizard } from "@/components/content-studio/CampaignWizard";

// Brand → AI Content Studio → New campaign: Run cause (Instant / Schedule), Configure,
// Targeting, Content (Email or WhatsApp), Template, Review. Opened from New campaign on
// Emails and Messaging, and from the studio's Create menu (?ch=email / ?ch=whatsapp).
export default async function NewCampaignPage({ searchParams }: { searchParams: Promise<{ ch?: string }> }) {
  const [profile, role, agency, { ch }] = await Promise.all([getCurrentProfile(), currentWorkspaceRole(), isAgencyPortal(), searchParams]);
  const data = await getCampaignWizardData(profile);
  return (
    <div className="st ncw-page">
      <CampaignWizard
        {...data}
        base={agency ? toAgencyPath("/brand/ai-studio") : "/brand/ai-studio"}
        draftKey={profile.id}
        initialChannel={ch === "email" || ch === "whatsapp" ? ch : null}
        canSend={role !== "viewer"}
      />
    </div>
  );
}
