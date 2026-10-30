import "../../marketing-automation.css";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { getMarketingHub } from "@/lib/marketing-data";
import { isEmailProviderConnected } from "@/lib/email";
import { isAgencyPortal, orgLabel } from "@/lib/portal";
import { toAgencyPath } from "@/lib/portal-path";
import { MarketingHub } from "@/components/marketing/MarketingHub";

// Brand → Marketing Automation: WhatsApp and Email campaigns to the creators
// in the brand's unlocked network.
export default async function BrandMarketingPage() {
  const profile = await getCurrentProfile();
  const [hub, agency] = await Promise.all([getMarketingHub(profile.id, profile.business_name || profile.full_name || `your ${orgLabel(profile).toLowerCase()}`), isAgencyPortal()]);
  // Agencies see /agency/… addresses; building the link here keeps server and browser HTML identical.
  const discoveryHref = agency ? toAgencyPath("/brand/discovery") : "/brand/discovery";
  const upgradeHref = agency ? toAgencyPath("/brand/membership") : "/brand/membership";
  const whatsappHref = agency ? toAgencyPath("/brand/marketing/whatsapp") : "/brand/marketing/whatsapp";
  const emailHref = agency ? toAgencyPath("/brand/marketing/email") : "/brand/marketing/email";
  return (
    <MarketingHub
      brandName={profile.business_name || profile.full_name || "Your brand"}
      network={hub.network}
      emailConnected={isEmailProviderConnected()}
      audience={hub.audience}
      channels={hub.channels}
      activity={hub.activity}
      totals={hub.totals}
      discoveryHref={discoveryHref}
      upgradeHref={upgradeHref}
      whatsappHref={whatsappHref}
      emailHref={emailHref}
    />
  );
}
