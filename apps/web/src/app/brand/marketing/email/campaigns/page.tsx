import { getCurrentProfile } from "@/lib/auth/require-role";
import { getEmailCampaigns } from "@/lib/email-suite/data";
import { isAgencyPortal } from "@/lib/portal";
import { toAgencyPath } from "@/lib/portal-path";
import { EmailCampaigns } from "@/components/email/EmailCampaigns";

export default async function EmailCampaignsPage() {
  const profile = await getCurrentProfile();
  const [campaigns, agency] = await Promise.all([getEmailCampaigns(profile.id), isAgencyPortal()]);
  return <EmailCampaigns campaigns={campaigns} base={agency ? toAgencyPath("/brand/marketing/email") : "/brand/marketing/email"} />;
}
