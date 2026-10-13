import { getCurrentProfile } from "@/lib/auth/require-role";
import { getWaAccount, getWaLabels, getWaQuickReplies } from "@/lib/whatsapp/data";
import { whatsappConnected } from "@/lib/whatsapp/provider";
import { WaSettings } from "@/components/whatsapp/WaSettings";

export default async function WhatsAppSettingsPage() {
  const profile = await getCurrentProfile();
  const [account, labels, quickReplies] = await Promise.all([getWaAccount(profile.id), getWaLabels(profile.id), getWaQuickReplies(profile.id)]);
  // The layout shows the activation screen instead when there is no account yet.
  if (!account) return null;
  return <WaSettings account={account} live={whatsappConnected()} labels={labels} quickReplies={quickReplies} />;
}
