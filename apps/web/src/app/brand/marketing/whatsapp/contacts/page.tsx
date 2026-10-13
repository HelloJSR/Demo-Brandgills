import { getCurrentProfile } from "@/lib/auth/require-role";
import { getWaContactSends, getWaContacts } from "@/lib/whatsapp/data";
import { WaContacts } from "@/components/whatsapp/WaContacts";

export default async function WhatsAppContactsPage() {
  const profile = await getCurrentProfile();
  const [contacts, sends] = await Promise.all([getWaContacts(profile.id), getWaContactSends(profile.id)]);
  return <WaContacts contacts={contacts} sends={sends} />;
}
