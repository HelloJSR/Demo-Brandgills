import "../../../whatsapp-suite.css";
import "../../../content-studio-emails.css";
import "../../../studio-campaigns.css";
import Link from "next/link";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { currentWorkspaceRole } from "@/lib/workspace";
import { isAgencyPortal } from "@/lib/portal";
import { toAgencyPath } from "@/lib/portal-path";
import { AI_MARKETING_LIVE } from "@/lib/ai-marketing";
import { getStudioCounts } from "@/lib/content-studio/counts";
import { waMissingMigration } from "@/lib/whatsapp/data";
import { whatsappConnected } from "@/lib/whatsapp/provider";
import { getCampaignSummary } from "@/lib/campaigns-summary/data";
import { recentNumbers, type SummaryCampaign } from "@/lib/campaigns-summary/types";
import { Icon } from "@/components/icons/Icon";
import { StatCard } from "@/components/content-studio/StudioBits";
import { StudioCampaigns } from "@/components/content-studio/StudioCampaigns";
import { TemplatesView } from "@/components/content-studio/StudioTemplatesView";

// Brand → AI Content Studio → Messaging: the WhatsApp numbers (campaigns, sent and read in
// the last 30 days, opted-in contacts), a campaigns overview and the campaigns list (each
// opens with Overview / Audience / Billing), with Messages and Contacts one click away.
// While WhatsApp Campaigns is closed (the live site today) it shows the templates instead.

/** Sent and read over the last 30 days (counted when the page is made). */
const last30 = (list: SummaryCampaign[]) => recentNumbers(list, Date.now());

export default async function StudioMessagingPage() {
  if (!AI_MARKETING_LIVE) return <TemplatesView back={false} />;
  const [profile, role, agency, missing] = await Promise.all([getCurrentProfile(), currentWorkspaceRole(), isAgencyPortal(), waMissingMigration()]);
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
  const [campaigns, counts] = await Promise.all([getCampaignSummary(profile.id, "whatsapp"), getStudioCounts(profile.id)]);
  const list = campaigns.campaigns.filter((c) => !c.archived);
  const running = list.filter((c) => c.status === "running").length;
  const recent = last30(campaigns.campaigns);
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
      <section className="st-bento" aria-label="WhatsApp numbers">
        <StatCard label="Campaigns" icon="send" value={list.length} delta={running ? `${running} running` : undefined} color="#3b82f6" feature />
        <StatCard label="Messages sent · 30 days" icon="trendUp" value={recent.sent.toLocaleString("en-IN")} color="#16a34a" />
        <StatCard label="Read rate · 30 days" icon="eye" value={recent.rate == null ? "—" : `${Math.round(recent.rate * 100)}%`} delta={recent.rate == null ? undefined : `${recent.seen.toLocaleString("en-IN")} people`} color="#8b5cf6" />
        <StatCard
          label="Opted-in contacts"
          icon="users"
          value={
            <>
              <span className="st-stat-n">{counts.contacts.toLocaleString("en-IN")}</span>
              <span className="st-stat-acts">
                <Link href={at("/brand/ai-studio/messaging/contacts")} className="st-chip" aria-label="View all contacts">
                  View all
                  <Icon name="chevronRight" size={12} />
                </Link>
              </span>
            </>
          }
          color="#d97706"
        />
      </section>
      <StudioCampaigns {...campaigns} channel="whatsapp" basePath={at("/brand/ai-studio")} canEdit={role !== "viewer"} live={whatsappConnected()} />
    </div>
  );
}
