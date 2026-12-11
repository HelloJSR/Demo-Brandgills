import "server-only";
import { createClient } from "@/lib/supabase/server";
import { AI_MARKETING_LIVE } from "@/lib/ai-marketing";
import { audienceLabel, type EmailAudience, type EmailCampaignStatus } from "@/lib/email-suite/types";
import type { WaCampaignStatus } from "@/lib/whatsapp/types";
import { programOf, type CampaignSummaryData, type SummaryCampaign, type SummaryEmailStats, type SummaryStatus, type SummaryWaStats } from "@/lib/campaigns-summary/types";

// Read side of AI Content Studio → Campaigns. Email campaigns (Email Marketing, sent from
// a template in Emails) and WhatsApp campaigns (Messaging) are listed together with their
// numbers. Everything goes through the signed-in session (RLS: the brand and its team).
// A table or column that isn't there yet (migrations 0065 / 0068 / 0117 / 0118) is skipped.

type Db = Awaited<ReturnType<typeof createClient>>;

const PAGE = 1000;
/** Stops a brand with a huge history from making one page load read forever. */
const MAX_ROWS = 100_000;

/** Reads every matching row, a page at a time (the database hands out 1,000 rows per request). */
async function readAll<T>(page: (from: number, to: number) => PromiseLike<{ data: unknown[] | null; error: unknown }>): Promise<T[] | null> {
  const out: T[] = [];
  for (let from = 0; from < MAX_ROWS; from += PAGE) {
    const { data, error } = await page(from, from + PAGE - 1);
    if (error) return from === 0 ? null : out;
    out.push(...((data ?? []) as T[]));
    if ((data?.length ?? 0) < PAGE) break;
  }
  return out;
}

const EMAIL_STATUS: Record<EmailCampaignStatus, SummaryStatus> = { draft: "draft", scheduled: "scheduled", queued: "running", sent: "completed", failed: "failed", cancelled: "cancelled" };
const WA_STATUS: Record<WaCampaignStatus, SummaryStatus> = { draft: "draft", scheduled: "scheduled", sending: "running", sent: "completed", failed: "failed", cancelled: "cancelled" };

type EmailRow = {
  id: string;
  name: string;
  template_id: string | null;
  audience: EmailAudience | null;
  status: EmailCampaignStatus;
  sent_at: string | null;
  total?: number | null;
  sent_count?: number | null;
  failed_count?: number | null;
  created_at: string;
  archived_at?: string | null;
  scheduled_at?: string | null;
};
type EmailMsgRow = {
  campaign_id: string;
  status: string;
  error?: string | null;
  delivered_at?: string | null;
  opened_at?: string | null;
  clicked_at?: string | null;
  bounced_at?: string | null;
  complained_at?: string | null;
};

const emptyEmail = (tracked: boolean): SummaryEmailStats => ({ total: 0, sent: 0, queued: 0, failed: 0, skipped: 0, delivered: 0, opened: 0, clicked: 0, bounced: 0, complained: 0, tracked });

async function emailCampaigns(db: Db, brandId: string, only?: string): Promise<{ list: SummaryCampaign[]; archive: boolean }> {
  const cols = "id, name, template_id, audience, status, sent_at, total, sent_count, failed_count, created_at";
  const read = (select: string) => {
    const q = db.from("email_campaigns").select(select).eq("brand_id", brandId);
    return (only ? q.eq("id", only) : q).order("created_at", { ascending: false }).limit(1000);
  };
  let archive = true;
  // archived_at comes with migration 0118, scheduled_at with 0119.
  let res: { data: unknown[] | null; error: unknown } = await read(`${cols}, archived_at, scheduled_at`);
  if (res.error) res = await read(`${cols}, archived_at`);
  if (res.error) {
    archive = false;
    res = await read(cols);
  }
  if (res.error) return { list: [], archive: false };
  const rows = (res.data ?? []) as EmailRow[];
  if (!rows.length) return { list: [], archive };

  // One row per email sent for a campaign. The delivery columns come with migration 0117.
  const tracking = "campaign_id, status, error, delivered_at, opened_at, clicked_at, bounced_at, complained_at";
  const msgs = (from: number, to: number, select: string) => {
    const q = db.from("email_messages").select(select).eq("brand_id", brandId).eq("direction", "out");
    return (only ? q.eq("campaign_id", only) : q.not("campaign_id", "is", null)).order("id").range(from, to);
  };
  let tracked = true;
  let messages = await readAll<EmailMsgRow>((f, t) => msgs(f, t, tracking));
  if (!messages) {
    tracked = false;
    messages = (await readAll<EmailMsgRow>((f, t) => msgs(f, t, "campaign_id, status, error"))) ?? [];
  }
  const stats = new Map<string, SummaryEmailStats>();
  const lastError = new Map<string, string>();
  for (const m of messages) {
    let s = stats.get(m.campaign_id);
    if (!s) stats.set(m.campaign_id, (s = emptyEmail(tracked)));
    s.total++;
    if (m.status === "sent") s.sent++;
    else if (m.status === "queued") s.queued++;
    else if (m.status === "failed") {
      s.failed++;
      if (m.error) lastError.set(m.campaign_id, m.error);
    } else if (m.status === "skipped") s.skipped++;
    if (m.delivered_at) s.delivered++;
    if (m.opened_at) s.opened++;
    if (m.clicked_at) s.clicked++;
    if (m.bounced_at) s.bounced++;
    if (m.complained_at) s.complained++;
  }

  const list = rows.map((r): SummaryCampaign => {
    const a = (r.audience ?? { all: true }) as EmailAudience;
    const status = EMAIL_STATUS[r.status] ?? "draft";
    return {
      key: `email:${r.id}`,
      id: r.id,
      channel: "email",
      name: r.name,
      status,
      program: programOf(a.tags ?? []),
      audience: audienceLabel(a),
      conditions: (a.ids?.length ? 1 : 0) + (a.tags?.length ?? 0) + (a.exclude?.length ?? 0),
      // Studio sends start the moment they're saved; the campaign is stamped sent_at when the last batch goes.
      start: status === "draft" ? null : status === "scheduled" ? (r.scheduled_at ?? r.created_at) : r.created_at,
      end: status === "completed" ? r.sent_at : null,
      created: r.created_at,
      archived: Boolean(r.archived_at),
      templateId: r.template_id,
      templateName: null,
      error: status === "failed" ? (lastError.get(r.id) ?? null) : null,
      // No email rows to count (removed, or before 0068 kept them): the campaign's own totals.
      email: stats.get(r.id) ?? { ...emptyEmail(false), total: Number(r.total ?? 0), sent: Number(r.sent_count ?? 0), failed: Number(r.failed_count ?? 0) },
      wa: null,
    };
  });
  return { list, archive };
}

type WaRow = {
  id: string;
  name: string;
  template_id: string;
  audience: { all?: boolean; tags?: string[]; label?: string } | null;
  status: WaCampaignStatus;
  scheduled_at: string | null;
  started_at?: string | null;
  sent_at: string | null;
  last_error?: string | null;
  created_at: string;
  archived_at?: string | null;
};
type WaRecipientRow = { campaign_id: string; status: string; replied: boolean };

const emptyWa = (): SummaryWaStats => ({ total: 0, pending: 0, sent: 0, delivered: 0, read: 0, replied: 0, failed: 0, skipped: 0 });

async function waCampaigns(db: Db, brandId: string, only?: string): Promise<{ list: SummaryCampaign[]; archive: boolean }> {
  const cols = "id, name, template_id, audience, status, scheduled_at, started_at, sent_at, last_error, created_at";
  const read = (select: string) => {
    const q = db.from("wa_campaigns").select(select).eq("brand_id", brandId);
    return (only ? q.eq("id", only) : q).order("created_at", { ascending: false }).limit(1000);
  };
  let archive = true;
  let res: { data: unknown[] | null; error: unknown } = await read(`${cols}, archived_at`);
  if (res.error) {
    archive = false;
    res = await read(cols);
  }
  if (res.error) {
    // Before 0066 there is no started_at / last_error.
    res = await read("id, name, template_id, audience, status, scheduled_at, sent_at, created_at");
  }
  if (res.error) return { list: [], archive: false };
  const rows = (res.data ?? []) as WaRow[];
  if (!rows.length) return { list: [], archive };

  const [recipients, { data: templates }] = await Promise.all([
    readAll<WaRecipientRow>((f, t) => {
      const q = db.from("wa_campaign_recipients").select("campaign_id, status, replied").eq("brand_id", brandId);
      return (only ? q.eq("campaign_id", only) : q).order("id").range(f, t);
    }),
    db.from("wa_templates").select("id, name").eq("brand_id", brandId),
  ]);
  const nameOf = new Map(((templates ?? []) as { id: string; name: string }[]).map((t) => [t.id, t.name]));
  const stats = new Map<string, SummaryWaStats>();
  for (const r of recipients ?? []) {
    let s = stats.get(r.campaign_id);
    if (!s) stats.set(r.campaign_id, (s = emptyWa()));
    s.total++;
    if (r.replied) s.replied++;
    if (r.status === "pending") s.pending++;
    else if (r.status === "failed") s.failed++;
    else if (r.status === "skipped") s.skipped++;
    else {
      // read implies delivered implies sent.
      s.sent++;
      if (r.status === "delivered" || r.status === "read") s.delivered++;
      if (r.status === "read") s.read++;
    }
  }

  const list = rows.map((r): SummaryCampaign => {
    const a = r.audience ?? { all: true };
    const status = WA_STATUS[r.status] ?? "draft";
    return {
      key: `whatsapp:${r.id}`,
      id: r.id,
      channel: "whatsapp",
      name: r.name,
      status,
      program: programOf(a.tags ?? []),
      audience: a.label || (a.tags?.length ? `Tagged ${a.tags.join(", ")}` : "All opted-in contacts"),
      conditions: a.tags?.length ?? 0,
      start: status === "draft" ? null : (r.started_at ?? r.scheduled_at ?? r.created_at),
      end: status === "completed" ? r.sent_at : null,
      created: r.created_at,
      archived: Boolean(r.archived_at),
      templateId: r.template_id,
      templateName: nameOf.get(r.template_id) ?? null,
      error: status === "failed" ? (r.last_error ?? null) : null,
      email: null,
      wa: stats.get(r.id) ?? emptyWa(),
    };
  });
  return { list, archive };
}

/** The brand's email or WhatsApp campaigns (or both), newest first, with their numbers. */
export async function getCampaignSummary(brandId: string, channel?: "email" | "whatsapp"): Promise<CampaignSummaryData> {
  const db = await createClient();
  const none = { list: [] as SummaryCampaign[], archive: false };
  const [email, wa] = await Promise.all([channel === "whatsapp" ? none : emailCampaigns(db, brandId), channel === "email" ? none : waCampaigns(db, brandId)]);
  const campaigns = [...email.list, ...wa.list].sort((a, b) => (b.start ?? b.created).localeCompare(a.start ?? a.created));
  return { campaigns, canArchive: channel === "whatsapp" ? wa.archive : email.archive, whatsappLive: AI_MARKETING_LIVE };
}

/** One campaign with its numbers, or null when it isn't the brand's. */
export async function getOneCampaign(brandId: string, channel: "email" | "whatsapp", id: string): Promise<{ campaign: SummaryCampaign; canArchive: boolean } | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const db = await createClient();
  const res = channel === "email" ? await emailCampaigns(db, brandId, id) : await waCampaigns(db, brandId, id);
  const campaign = res.list[0];
  return campaign ? { campaign, canArchive: res.archive } : null;
}
