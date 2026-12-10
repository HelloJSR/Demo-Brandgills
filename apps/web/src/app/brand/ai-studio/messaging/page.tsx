import "../../../whatsapp-suite.css";
import "../../../content-studio-emails.css";
import Link from "next/link";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { isAgencyPortal } from "@/lib/portal";
import { toAgencyPath } from "@/lib/portal-path";
import { AI_MARKETING_LIVE } from "@/lib/ai-marketing";
import { getStudioCounts } from "@/lib/content-studio/counts";
import { getWaCampaigns, waMissingMigration } from "@/lib/whatsapp/data";
import { whatsappConnected } from "@/lib/whatsapp/provider";
import { Icon } from "@/components/icons/Icon";
import { WaCampaigns } from "@/components/whatsapp/WaCampaigns";
import { TemplatesView } from "@/components/content-studio/StudioTemplatesView";

// Brand → AI Content Studio → Messaging: the WhatsApp campaigns list (search, status
// filters, Overview, New Campaign), with Messages (templates) and Contacts one click away.
// While WhatsApp Campaigns is closed (the live site today) it shows the templates instead.
export default async function StudioMessagingPage() {
  if (!AI_MARKETING_LIVE) return <TemplatesView back={false} />;
  const [profile, agency, missing] = await Promise.all([getCurrentProfile(), isAgencyPortal(), waMissingMigration()]);
  const at = (p: string) => (agency ? toAgencyPath(p) : p);
  if (missing) {
    return (
      <div className="ccal-card">
        <div className="ccal-empty">
          <b>Campaigns are almost ready</b>
          WhatsApp needs its database update first (migration {missing}).
        </div>
      </div>
    );
  }
  const [campaigns, counts] = await Promise.all([getWaCampaigns(profile.id), getStudioCounts(profile.id)]);
  return (
    <div className="st-sub">
      <nav className="st-jump" aria-label="Messaging">
        <Link href={at("/brand/ai-studio/messaging/templates")}>
          <Icon name="chatDouble" size={14} />
          Messages <b>{counts.messaging.toLocaleString("en-IN")}</b>
          <Icon name="chevronRight" size={13} />
        </Link>
        <Link href={at("/brand/ai-studio/messaging/contacts")}>
          <Icon name="users" size={14} />
          Contacts <b>{counts.contacts.toLocaleString("en-IN")}</b>
          <Icon name="chevronRight" size={13} />
        </Link>
      </nav>
      <div className="wa st-wa">
        <WaCampaigns campaigns={campaigns} live={whatsappConnected()} base={at("/brand/ai-studio/messaging/campaigns")} />
      </div>
    </div>
  );
}
