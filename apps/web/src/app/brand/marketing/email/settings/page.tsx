import { getCurrentProfile } from "@/lib/auth/require-role";
import { getEmailSettings } from "@/lib/email-suite/data";
import { isMarketingEmailLive } from "@/lib/email-suite/dispatch";
import { EmailSettingsForm } from "@/components/email/EmailSettingsForm";

export default async function EmailSettingsPage() {
  const profile = await getCurrentProfile();
  const settings = await getEmailSettings(profile.id);
  return <EmailSettingsForm settings={settings} defaultName={profile.business_name || profile.full_name || ""} live={isMarketingEmailLive()} />;
}
