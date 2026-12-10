import { getCurrentProfile } from "@/lib/auth/require-role";
import { getEmailContacts, getEmailMessages, getEmailSettings } from "@/lib/email-suite/data";
import { isMarketingEmailLive } from "@/lib/email-suite/dispatch";
import { isAgencyPortal } from "@/lib/portal";
import { toAgencyPath } from "@/lib/portal-path";
import { EmailInbox } from "@/components/email/EmailInbox";

export default async function EmailInboxPage() {
  const profile = await getCurrentProfile();
  const [messages, contacts, settings, agency] = await Promise.all([getEmailMessages(profile.id), getEmailContacts(profile.id), getEmailSettings(profile.id), isAgencyPortal()]);
  return (
    <EmailInbox
      messages={messages}
      people={contacts.filter((c) => c.subscribed).slice(0, 2000).map((c) => ({ email: c.email, name: c.name }))}
      base={agency ? toAgencyPath("/brand/marketing/email") : "/brand/marketing/email"}
      sender={settings?.sender_name || profile.business_name || profile.full_name || "You"}
      live={isMarketingEmailLive()}
    />
  );
}
