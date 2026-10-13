import { getCurrentProfile } from "@/lib/auth/require-role";
import { getWaCampaigns } from "@/lib/whatsapp/data";
import { whatsappConnected } from "@/lib/whatsapp/provider";
import { WaCampaigns } from "@/components/whatsapp/WaCampaigns";

export default async function WhatsAppCampaignsPage() {
  const profile = await getCurrentProfile();
  return <WaCampaigns campaigns={await getWaCampaigns(profile.id)} live={whatsappConnected()} />;
}
