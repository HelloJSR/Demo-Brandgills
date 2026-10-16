import { getCurrentProfile } from "@/lib/auth/require-role";
import { getWaCampaigns } from "@/lib/whatsapp/data";
import { whatsappConnected } from "@/lib/whatsapp/provider";
import { isAgencyPortal } from "@/lib/portal";
import { toAgencyPath } from "@/lib/portal-path";
import { WaCampaigns } from "@/components/whatsapp/WaCampaigns";

export default async function WhatsAppCampaignsPage() {
  const profile = await getCurrentProfile();
  const [campaigns, agency] = await Promise.all([getWaCampaigns(profile.id), isAgencyPortal()]);
  const base = "/brand/marketing/whatsapp/campaigns";
  return <WaCampaigns campaigns={campaigns} live={whatsappConnected()} base={agency ? toAgencyPath(base) : base} />;
}
