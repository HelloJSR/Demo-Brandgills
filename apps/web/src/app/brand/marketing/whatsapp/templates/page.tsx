import { getCurrentProfile } from "@/lib/auth/require-role";
import { getWaAccount, getWaTemplates } from "@/lib/whatsapp/data";
import { whatsappTemplatesConnected } from "@/lib/whatsapp/provider";
import { WaTemplates } from "@/components/whatsapp/WaTemplates";

export default async function WhatsAppTemplatesPage() {
  const profile = await getCurrentProfile();
  const [account, templates] = await Promise.all([getWaAccount(profile.id), getWaTemplates(profile.id)]);
  // The layout shows the activation screen instead when there is no account yet.
  if (!account) return null;
  return <WaTemplates templates={templates} live={whatsappTemplatesConnected()} businessName={account.display_name} />;
}
