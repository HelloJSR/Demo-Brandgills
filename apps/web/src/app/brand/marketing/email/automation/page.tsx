import { getCurrentProfile } from "@/lib/auth/require-role";
import { getEmailAutomations, getEmailContacts, getEmailSettings } from "@/lib/email-suite/data";
import { EmailAutomation } from "@/components/email/EmailAutomation";

export default async function EmailAutomationPage() {
  const profile = await getCurrentProfile();
  const [automations, contacts, settings] = await Promise.all([getEmailAutomations(profile.id), getEmailContacts(profile.id), getEmailSettings(profile.id)]);
  const tags = Array.from(new Set(contacts.flatMap((c) => c.tags))).sort((a, b) => a.localeCompare(b));
  const brandName = profile.business_name || profile.full_name || "Your brand";
  return <EmailAutomation automations={automations} tags={tags} brandName={brandName} sender={settings?.sender_name || brandName} />;
}
