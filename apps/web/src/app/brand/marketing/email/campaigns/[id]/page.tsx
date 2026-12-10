import Link from "next/link";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { getEmailCampaign, getEmailSettings } from "@/lib/email-suite/data";
import { isMarketingEmailLive } from "@/lib/email-suite/dispatch";
import { isAgencyPortal } from "@/lib/portal";
import { toAgencyPath } from "@/lib/portal-path";
import { EmptyState } from "@/components/ui/EmptyState";
import { EmailCampaignDetail } from "@/components/email/EmailCampaignDetail";

export default async function EmailCampaignPage({ params }: { params: Promise<{ id: string }> }) {
  const [profile, { id }, agency] = await Promise.all([getCurrentProfile(), params, isAgencyPortal()]);
  const base = agency ? toAgencyPath("/brand/marketing/email") : "/brand/marketing/email";
  const [detail, settings] = await Promise.all([/^[0-9a-f-]{36}$/i.test(id) ? getEmailCampaign(profile.id, id) : Promise.resolve(null), getEmailSettings(profile.id)]);
  if (!detail) {
    return (
      <EmptyState
        icon="send"
        title="Campaign not found"
        desc="It may have been deleted."
        action={
          <Link href={`${base}/campaigns`} className="btn btn-gold">
            Back to Campaigns
          </Link>
        }
      />
    );
  }
  const brandName = profile.business_name || profile.full_name || "Your brand";
  return <EmailCampaignDetail campaign={detail.campaign} messages={detail.messages} base={base} live={isMarketingEmailLive()} brandName={brandName} sender={settings?.sender_name || brandName} />;
}
