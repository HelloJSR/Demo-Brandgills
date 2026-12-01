import "../../../email-suite.css";
import "../../../content-studio-emails.css";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { currentWorkspaceRole } from "@/lib/workspace";
import { getStudioEmails } from "@/lib/content-studio/emails";
import { StudioEmails } from "@/components/content-studio/StudioEmails";

// Brand → AI Content Studio → Emails: the brand's email templates (the same ones
// Email Marketing uses), with tags, search, grid / list and a two-step create.
export default async function StudioEmailsPage() {
  const [profile, role] = await Promise.all([getCurrentProfile(), currentWorkspaceRole()]);
  const brandName = profile.business_name || profile.full_name || "Your brand";
  const { templates, customers, missing, sender, sent30 } = await getStudioEmails(profile.id, brandName);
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
    />
  );
}
