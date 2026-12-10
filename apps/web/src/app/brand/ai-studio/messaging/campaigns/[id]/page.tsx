import Link from "next/link";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { isAgencyPortal } from "@/lib/portal";
import { toAgencyPath } from "@/lib/portal-path";
import { getWaAccount, getWaCampaign } from "@/lib/whatsapp/data";
import { whatsappConnected } from "@/lib/whatsapp/provider";
import { EmptyState } from "@/components/ui/EmptyState";
import { WaCampaignDetail } from "@/components/whatsapp/WaCampaignDetail";

// Brand → AI Content Studio → Messaging → Campaigns → one campaign: its numbers and recipients.
export default async function StudioCampaignPage({ params }: { params: Promise<{ id: string }> }) {
  const [profile, { id }, agency] = await Promise.all([getCurrentProfile(), params, isAgencyPortal()]);
  const [account, detail] = await Promise.all([getWaAccount(profile.id), /^[0-9a-f-]{36}$/i.test(id) ? getWaCampaign(profile.id, id) : Promise.resolve(null)]);
  const base = agency ? toAgencyPath("/brand/ai-studio/messaging/campaigns") : "/brand/ai-studio/messaging/campaigns";
  if (!detail) {
    return (
      <EmptyState
        icon="send"
        title="Campaign not found"
        desc="It may have been deleted."
        action={
          <Link href={base} className="btn btn-gold">
            Back to Campaigns
          </Link>
        }
      />
    );
  }
  return <WaCampaignDetail detail={detail} live={whatsappConnected()} businessName={account?.display_name || profile.business_name || profile.full_name || "Your brand"} base={base} />;
}
