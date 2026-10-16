import Link from "next/link";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { getWaAccount, getWaCampaign } from "@/lib/whatsapp/data";
import { whatsappConnected } from "@/lib/whatsapp/provider";
import { EmptyState } from "@/components/ui/EmptyState";
import { WaCampaignDetail } from "@/components/whatsapp/WaCampaignDetail";

export default async function WhatsAppCampaignPage({ params }: { params: Promise<{ id: string }> }) {
  const [profile, { id }] = await Promise.all([getCurrentProfile(), params]);
  const [account, detail] = await Promise.all([getWaAccount(profile.id), /^[0-9a-f-]{36}$/i.test(id) ? getWaCampaign(profile.id, id) : Promise.resolve(null)]);
  // The layout shows the activation screen instead when there is no account yet.
  if (!account) return null;
  if (!detail) {
    return (
      <EmptyState
        icon="send"
        title="Campaign not found"
        desc="It may have been deleted."
        action={
          <Link href="/brand/marketing/whatsapp/campaigns" className="btn btn-gold">
            Back to Campaigns
          </Link>
        }
      />
    );
  }
  return <WaCampaignDetail detail={detail} live={whatsappConnected()} businessName={account.display_name} />;
}
