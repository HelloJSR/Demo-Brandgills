import { getCurrentProfile } from "@/lib/auth/require-role";
import { getEmailContacts } from "@/lib/email-suite/data";
import { EmailAudience } from "@/components/email/EmailAudience";

export default async function EmailAudiencePage() {
  const profile = await getCurrentProfile();
  const contacts = await getEmailContacts(profile.id);
  return <EmailAudience contacts={contacts} />;
}
