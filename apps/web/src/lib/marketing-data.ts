import "server-only";
import { followerTierBands } from "@/lib/follower-tiers";
import { getFollowerTiers } from "@/lib/follower-tiers-server";
import { createClient } from "@/lib/supabase/server";
import { getNetwork } from "@/lib/marketing-audience";
import { limitUsage } from "@/lib/plan-limits";
import { fmtDate, fmtRelativeTime } from "@/lib/format";

// Data for Brand → Marketing Automation: the WhatsApp and Email cards, the
// recent-activity feed and the audience options of the campaign wizard. All of
// it comes from the brand's real campaigns (marketing_campaigns) and network.

export type HubChannel = "wa" | "email";
export type CampaignStatus = "queued" | "sent" | "failed" | "cancelled";

export interface HubCampaign {
  id: string;
  channel: HubChannel;
  status: CampaignStatus;
  title: string;
  subject: string | null;
  body: string;
  recipients: number;
  createdLabel: string;
  sentLabel: string | null;
  /** From the Email Marketing suite (its own campaign page), not the quick-send wizard. */
  suite: boolean;
}

export interface HubKpi {
  label: string;
  value: string;
  delta: string | null;
  up: boolean;
  trend: number[];
}

export interface ChannelView {
  campaigns: number;
  sentCampaigns: number;
  reached: number;
  kpis: HubKpi[];
  /** Why some tiles show a dash: what isn't tracked yet. */
  kpiNote: string;
  /** Messages used this plan period and the plan cap (null = no cap). */
  usage: { used: number; limit: number | null };
  latest: HubCampaign | null;
}

export interface AudienceOptions {
  network: number;
  tiers: { value: string; label: string; count: number }[];
  categories: { value: string; count: number }[];
}

export interface ActivityItem {
  key: string;
  channel: HubChannel;
  text: string;
  time: string;
}

interface Row {
  id: string;
  channel: "email" | "whatsapp";
  subject: string | null;
  body: string;
  recipient_count: number;
  status: CampaignStatus;
  created_at: string;
  sent_at: string | null;
  suite?: boolean;
}

/** Placeholders filled in, so a campaign's label reads naturally. */
const plain = (s: string, brandName: string) => s.replaceAll("{{creator_name}}", "there").replaceAll("{{brand_name}}", brandName);
const snippet = (s: string, brandName: string, n = 48) => {
  const t = plain(s, brandName).replace(/\s+/g, " ").trim();
  return t.length > n ? `${t.slice(0, n - 1)}…` : t;
};
const num = (n: number) => n.toLocaleString("en-US");

/** The last `n` calendar months (oldest first) as YYYY-MM keys. */
function monthKeys(n: number): string[] {
  const now = new Date();
  return Array.from({ length: n }, (_, i) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - (n - 1 - i), 1)).toISOString().slice(0, 7));
}

function pctDelta(cur: number, prev: number): { text: string | null; up: boolean } {
  if (!cur && !prev) return { text: null, up: true };
  if (!prev) return { text: "New", up: true };
  const p = Math.round(((cur - prev) / prev) * 100);
  return { text: `${p >= 0 ? "+" : ""}${p}%`, up: p >= 0 };
}

function channelView(ch: HubChannel, rows: HubCampaign[], raw: Map<string, Row>, keys: string[], usage: ChannelView["usage"]): ChannelView {
  const created = (r: HubCampaign) => raw.get(r.id)!.created_at;
  const series = (pick: (r: HubCampaign) => number, filter: (r: HubCampaign) => boolean = () => true) => keys.map((k) => rows.filter((r) => filter(r) && created(r).slice(0, 7) === k).reduce((a, r) => a + pick(r), 0));
  const reached = series((r) => r.recipients, (r) => r.status === "sent");
  const last = keys.length - 1;
  const dr = pctDelta(reached[last], reached[last - 1]);
  const sent = rows.filter((r) => r.status === "sent");
  const totalSent = sent.reduce((a, r) => a + r.recipients, 0);
  // Delivery, replies, opens and clicks need a provider that reports them back; until then they show a dash.
  const untracked = (label: string): HubKpi => ({ label, value: "—", delta: null, up: true, trend: keys.map(() => 0) });

  const kpis: HubKpi[] = [
    { label: "Sent", value: num(totalSent), delta: dr.text, up: dr.up, trend: reached },
    ...(ch === "wa" ? [untracked("Delivered"), untracked("Replies")] : [untracked("Open rate"), untracked("Click rate")]),
  ];

  return {
    campaigns: rows.length,
    sentCampaigns: sent.length,
    reached: totalSent,
    kpis,
    kpiNote: ch === "wa" ? "Delivered and replies show up once WhatsApp Business is connected." : "Open and click rates need e-mail tracking, which isn't switched on yet.",
    usage,
    latest: rows[0] ?? null,
  };
}

export async function getMarketingHub(brandId: string, brandName: string) {
  const supabase = await createClient();
  const [{ data: quick }, { data: suiteRows }, network] = await Promise.all([
    supabase.from("marketing_campaigns").select("id, channel, subject, body, recipient_count, status, created_at, sent_at").eq("brand_id", brandId).order("created_at", { ascending: false }).limit(300),
    // The Email Marketing suite's own campaigns (a missing table, before its migration, just reads as none).
    supabase.from("email_campaigns").select("id, subject, body, total, sent_count, status, created_at, sent_at").eq("brand_id", brandId).neq("status", "draft").order("created_at", { ascending: false }).limit(300),
    getNetwork(brandId),
  ]);
  const suite: Row[] = ((suiteRows ?? []) as { id: string; subject: string; body: string; total: number; sent_count: number; status: CampaignStatus; created_at: string; sent_at: string | null }[]).map((r) => ({
    id: r.id,
    channel: "email",
    subject: r.subject,
    body: r.body,
    recipient_count: r.status === "sent" ? r.sent_count : r.total,
    status: r.status,
    created_at: r.created_at,
    sent_at: r.sent_at,
    suite: true,
  }));
  const data = [...((quick ?? []) as Row[]), ...suite].sort((a, b) => b.created_at.localeCompare(a.created_at));
  const [waUsage, emailUsage] = await Promise.all([limitUsage(brandId, "brand.marketing_whatsapp"), limitUsage(brandId, "brand.marketing_email")]);
  const raw = new Map<string, Row>();
  const all: HubCampaign[] = data.map((r) => {
    raw.set(r.id, r);
    const channel: HubChannel = r.channel === "whatsapp" ? "wa" : "email";
    return {
      id: r.id,
      channel,
      status: r.status,
      title: channel === "email" && r.subject ? plain(r.subject, brandName) : snippet(r.body, brandName),
      subject: r.subject,
      body: r.body,
      recipients: r.recipient_count,
      createdLabel: fmtRelativeTime(r.created_at),
      sentLabel: r.sent_at ? fmtDate(r.sent_at) : null,
      suite: !!r.suite,
    };
  });

  const keys = monthKeys(7);
  const wa = all.filter((c) => c.channel === "wa");
  const email = all.filter((c) => c.channel === "email");

  const activity: ActivityItem[] = all.slice(0, 7).map((c) => ({
    key: c.id,
    channel: c.channel,
    text:
      c.status === "sent"
        ? `Sent to ${num(c.recipients)} creator${c.recipients === 1 ? "" : "s"}: “${c.title}”`
        : c.status === "failed"
          ? `Sending failed: “${c.title}”`
          : c.status === "cancelled"
            ? `Cancelled: “${c.title}”`
            : `Queued for ${num(c.recipients)} creator${c.recipients === 1 ? "" : "s"}: “${c.title}”`,
    time: c.createdLabel,
  }));

  const tierCount = new Map<string, number>();
  const catCount = new Map<string, number>();
  for (const c of network) {
    tierCount.set(c.tier, (tierCount.get(c.tier) ?? 0) + 1);
    if (c.category) catCount.set(c.category, (catCount.get(c.category) ?? 0) + 1);
  }
  const audience: AudienceOptions = {
    network: network.length,
    tiers: followerTierBands(await getFollowerTiers()).map((t) => ({ value: t.value, label: t.label, count: tierCount.get(t.value) ?? 0 })).filter((t) => t.count > 0),
    categories: [...catCount.entries()].sort((a, b) => b[1] - a[1]).map(([value, count]) => ({ value, count })),
  };

  const waView = channelView("wa", wa, raw, keys, waUsage);
  const emailView = channelView("email", email, raw, keys, emailUsage);

  return {
    network: network.length,
    audience,
    channels: { wa: waView, email: emailView },
    activity,
    totals: {
      campaigns: all.length,
      reached: waView.reached + emailView.reached,
    },
  };
}
