import { getCurrentProfile } from "@/lib/auth/require-role";
import { getEmailSettings, getEmailTemplates } from "@/lib/email-suite/data";
import { isAgencyPortal } from "@/lib/portal";
import { toAgencyPath } from "@/lib/portal-path";
import { EmailTemplates } from "@/components/email/EmailTemplates";

export default async function EmailTemplatesPage() {
  const profile = await getCurrentProfile();
  const [templates, settings, agency] = await Promise.all([getEmailTemplates(profile.id), getEmailSettings(profile.id), isAgencyPortal()]);
  const brandName = profile.business_name || profile.full_name || "Your brand";
  const base = agency ? toAgencyPath("/brand/marketing/email") : "/brand/marketing/email";
  return <EmailTemplates templates={templates} base={base} brandName={brandName} sender={settings?.sender_name || brandName} />;
}
