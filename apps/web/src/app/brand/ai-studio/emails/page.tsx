import "../../../email-suite.css";
import "../../../content-studio-emails.css";
import "../../../studio-campaigns.css";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { currentWorkspaceRole } from "@/lib/workspace";
import { isAgencyPortal } from "@/lib/portal";
import { toAgencyPath } from "@/lib/portal-path";
import { getStudioEmails } from "@/lib/content-studio/emails";
import { getCampaignSummary } from "@/lib/campaigns-summary/data";
import { StudioEmails } from "@/components/content-studio/StudioEmails";

// Brand → AI Content Studio → Emails: Campaigns (every email sent to customers, with an
// overview and a list; each opens with Overview / Audience / Billing) and Templates (the
// same templates Email Marketing uses, with tags, search, grid / list, create and Send).
export default async function StudioEmailsPage({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  const [profile, role, agency, { view }] = await Promise.all([getCurrentProfile(), currentWorkspaceRole(), isAgencyPortal(), searchParams]);
  const brandName = profile.business_name || profile.full_name || "Your brand";
  const [{ templates, customers, missing, sender, sent30 }, campaigns] = await Promise.all([getStudioEmails(profile.id, brandName), getCampaignSummary(profile.id, "email")]);
  return (
    <StudioEmails
      initialTemplates={templates}
      initialCustomers={customers}
      missing={missing}
      canEdit={role !== "viewer"}
      isDev={process.env.NODE_ENV !== "production"}
      brandName={brandName}
      sender={sender}
      sent30={sent30}
      campaigns={campaigns}
      basePath={agency ? toAgencyPath("/brand/ai-studio") : "/brand/ai-studio"}
      initialView={view === "templates" ? "templates" : "campaigns"}
    />
  );
}
