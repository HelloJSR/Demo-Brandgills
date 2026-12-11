import "server-only";
import { headers } from "next/headers";
import { featureCost } from "@brandgills/shared";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { AI_MARKETING_LIVE } from "@/lib/ai-marketing";
import { getFeatureConfig } from "@/lib/features";
import { limitUsage } from "@/lib/plan-limits";
import { getEmailSettings, senderOf } from "@/lib/email-suite/data";
import { renderDesigned, renderEmail } from "@/lib/email-suite/dispatch";
import { marketingFromAddress, resendConnected } from "@/lib/email-suite/resend";
import { fillEmail, type EmailAudience } from "@/lib/email-suite/types";
import { renderTemplate, type WaButton, type WaHeaderType } from "@/lib/whatsapp/types";
import { getOneCampaign } from "@/lib/campaigns-summary/data";
import type { CampaignDetailData, DetailCharge, DetailPerson, SummaryChannel } from "@/lib/campaigns-summary/types";

// AI Content Studio → Campaigns → one campaign: what was sent, to whom, and what it cost.
// Reads go through the signed-in session (RLS). Two reads use the service role, after the
// campaign is confirmed as the brand's: the credit records (only the account owner can read
// them, and team members should see Billing too) and the name of who sent it.

const SAMPLE = "Aditi Sharma";
const PEOPLE_MAX = 20_000;
const PAGE = 1000;
/** An older send (before charges were tagged) is matched to a charge made this close to it. */
const MATCH_WINDOW_MS = 3 * 60_000;

type Db = Awaited<ReturnType<typeof createClient>>;

/** Service role on the site; the in-memory store on the local demo pages (never the real database). */
async function trusted(): Promise<Db> {
  if (process.env.NODE_ENV !== "production" && (await headers()).get("x-bg-demo") === "ai-studio") return createClient();
  return createAdminClient() as unknown as Db;
}

async function pages<T>(read: (from: number, to: number) => PromiseLike<{ data: unknown[] | null; error: unknown }>): Promise<{ rows: T[]; capped: boolean } | null> {
  const rows: T[] = [];
  for (let from = 0; from < PEOPLE_MAX; from += PAGE) {
    const { data, error } = await read(from, from + PAGE - 1);
    if (error) return from === 0 ? null : { rows, capped: false };
    rows.push(...((data ?? []) as T[]));
    if ((data?.length ?? 0) < PAGE) return { rows, capped: false };
  }
  return { rows, capped: true };
}

async function headCount(db: Db, table: string, brandId: string, filter?: [string, boolean]): Promise<number> {
  let q = db.from(table).select("id", { count: "exact", head: true }).eq("brand_id", brandId);
  if (filter) q = q.eq(filter[0], filter[1]);
  const { count } = await q;
  return count ?? 0;
}

async function personName(id: string | null): Promise<string | null> {
  if (!id) return null;
  const { data } = await (await trusted()).from("profiles").select("full_name, business_name").eq("id", id).maybeSingle();
  const p = data as { full_name: string | null; business_name: string | null } | null;
  return p?.full_name || p?.business_name || null;
}

/** Credits charged for this campaign. Older sends weren't tagged, so they're matched by time. */
async function charges(brandId: string, channel: SummaryChannel, id: string, sentAt: string | null): Promise<DetailCharge[]> {
  const admin = await trusted();
  const base = () => admin.from("access_unlocks").select("target_id, credits_spent, created_at").eq("profile_id", brandId).eq("rule_key", "brand.marketing_send");
  const { data: tagged } = await base().like("target_id", `${channel}:${id}:%`).order("created_at", { ascending: true });
  const exact = ((tagged ?? []) as { credits_spent: number; created_at: string }[]).map((r) => ({ at: r.created_at, credits: Number(r.credits_spent ?? 0), exact: true }));
  if (exact.length || !sentAt) return exact;
  const t = Date.parse(sentAt);
  const { data: near } = await base()
    .gte("created_at", new Date(t - MATCH_WINDOW_MS).toISOString())
    .lte("created_at", new Date(t + MATCH_WINDOW_MS).toISOString())
    .limit(20);
  const untagged = ((near ?? []) as { target_id: string; credits_spent: number; created_at: string }[]).filter((r) => !r.target_id.includes(":"));
  untagged.sort((a, b) => Math.abs(Date.parse(a.created_at) - t) - Math.abs(Date.parse(b.created_at) - t));
  const hit = untagged[0];
  return hit ? [{ at: hit.created_at, credits: Number(hit.credits_spent ?? 0), exact: false }] : [];
}

/** When the send (and its charge) happened; nothing was charged for drafts or campaigns still waiting. */
const sentAtOf = (c: { status: string; start: string | null; created: string }) => (c.status === "draft" || c.status === "scheduled" ? null : (c.start ?? c.created));

type EmailMsg = {
  to_email: string;
  to_name: string | null;
  status: string;
  error: string | null;
  sent_at?: string | null;
  delivered_at?: string | null;
  opened_at?: string | null;
  clicked_at?: string | null;
  bounced_at?: string | null;
  complained_at?: string | null;
};

function emailPerson(m: EmailMsg): DetailPerson {
  const result: DetailPerson["result"] = m.complained_at
    ? "spam"
    : m.bounced_at
      ? "bounced"
      : m.clicked_at
        ? "clicked"
        : m.opened_at
          ? "opened"
          : m.delivered_at
            ? "delivered"
            : m.status === "sent"
              ? "sent"
              : m.status === "failed"
                ? "failed"
                : m.status === "skipped"
                  ? "skipped"
                  : "waiting";
  return { name: m.to_name, contact: m.to_email, result, error: m.error, sentAt: m.sent_at ?? null, deliveredAt: m.delivered_at ?? null, seenAt: m.opened_at ?? null, clickedAt: m.clicked_at ?? null };
}

type WaRecipient = {
  contact_name: string | null;
  phone: string;
  status: string;
  replied: boolean;
  replied_at: string | null;
  error: string | null;
  sent_at: string | null;
  delivered_at: string | null;
  read_at: string | null;
};

function waPerson(r: WaRecipient): DetailPerson {
  const result: DetailPerson["result"] = r.replied
    ? "replied"
    : r.status === "read"
      ? "read"
      : r.status === "delivered"
        ? "delivered"
        : r.status === "sent"
          ? "sent"
          : r.status === "failed"
            ? "failed"
            : r.status === "skipped"
              ? "skipped"
              : "waiting";
  return { name: r.contact_name, contact: r.phone, result, error: r.error, sentAt: r.sent_at, deliveredAt: r.delivered_at, seenAt: r.read_at, clickedAt: r.replied_at };
}

export async function getCampaignDetail(
  profile: { id: string; credits?: number | null; business_name?: string | null; full_name?: string | null },
  channel: SummaryChannel,
  id: string,
  canEdit: boolean,
): Promise<CampaignDetailData | null> {
  const brandId = profile.id;
  const one = await getOneCampaign(brandId, channel, id);
  if (!one) return null;
  const { campaign } = one;
  const db = await createClient();
  const brandName = profile.business_name || profile.full_name || "your brand";

  const feature = await getFeatureConfig("brand.marketing_send", brandId);
  const billingBase = {
    mode: feature.mode === "off" ? ("off" as const) : featureCost(feature) > 0 ? ("credits" as const) : ("free" as const),
    costNow: featureCost(feature),
    balance: Number(profile.credits ?? 0),
  };

  if (channel === "email") {
    let row = (await db.from("email_campaigns").select("subject, body, html, audience, created_by").eq("id", id).eq("brand_id", brandId).maybeSingle()).data as {
      subject: string;
      body: string;
      html?: string | null;
      audience: EmailAudience | null;
      created_by: string | null;
    } | null;
    // Before migration 0117 there is no html column.
    if (!row) row = (await db.from("email_campaigns").select("subject, body, audience, created_by").eq("id", id).eq("brand_id", brandId).maybeSingle()).data as typeof row;
    // A campaign saved without its own copy shows the template it was sent from.
    if (row && !row.html && !String(row.body ?? "").trim() && campaign.templateId) {
      let t = (await db.from("email_templates").select("subject, body, html").eq("id", campaign.templateId).eq("brand_id", brandId).maybeSingle()).data as { subject?: string; body?: string; html?: string | null } | null;
      if (!t) t = (await db.from("email_templates").select("subject, body").eq("id", campaign.templateId).eq("brand_id", brandId).maybeSingle()).data as typeof t;
      if (t) row = { ...row, subject: row.subject || t.subject || "", body: t.body ?? "", html: t.html ?? null };
    }
    const audience = (row?.audience ?? { all: true }) as EmailAudience;
    const full = "to_email, to_name, status, error, sent_at, delivered_at, opened_at, clicked_at, bounced_at, complained_at";
    const read = (select: string) => (from: number, to: number) => db.from("email_messages").select(select).eq("brand_id", brandId).eq("campaign_id", id).order("created_at", { ascending: true }).range(from, to);
    const [settings, people, reachable, database, chargeList, allowance, publishedBy] = await Promise.all([
      getEmailSettings(brandId),
      pages<EmailMsg>(read(full)).then((r) => r ?? pages<EmailMsg>(read("to_email, to_name, status, error"))),
      headCount(db, "email_contacts", brandId, ["subscribed", true]),
      headCount(db, "email_contacts", brandId),
      charges(brandId, "email", id, sentAtOf(campaign)),
      limitUsage(brandId, "brand.marketing_email").catch(() => null),
      personName(row?.created_by ?? null),
    ]);
    const sender = senderOf(settings, brandName);
    const sample = { name: SAMPLE, brandName };
    const previewHtml = row
      ? row.html
        ? renderDesigned(row.html, sender, brandName, null, SAMPLE).html
        : renderEmail(fillEmail(String(row.body ?? ""), sample), sender, brandName, null).html
      : null;
    return {
      campaign,
      canArchive: one.canArchive,
      whatsappLive: AI_MARKETING_LIVE,
      canEdit,
      subject: row ? fillEmail(String(row.subject ?? ""), sample) : null,
      previewHtml,
      waMessage: null,
      sender: { name: sender.sender_name || brandName, address: resendConnected() ? marketingFromAddress() : "noreply@brandgills.ai", replyTo: sender.reply_to },
      publishedBy,
      audienceTags: audience.tags ?? [],
      excludedTags: audience.exclude ?? [],
      chosen: audience.ids?.length ?? 0,
      reach: { reachable, database },
      people: (people?.rows ?? []).map(emailPerson),
      peopleCapped: people?.capped ?? false,
      billing: { ...billingBase, charges: chargeList, allowance },
    };
  }

  // WhatsApp
  const { data: wa } = await db.from("wa_campaigns").select("template_id, audience, variables, header_value, created_by").eq("id", id).eq("brand_id", brandId).maybeSingle();
  const w = wa as { template_id: string; audience: { tags?: string[] } | null; variables: Record<string, string> | null; header_value: string | null; created_by: string | null } | null;
  const read = (from: number, to: number) =>
    db.from("wa_campaign_recipients").select("contact_name, phone, status, replied, replied_at, error, sent_at, delivered_at, read_at").eq("brand_id", brandId).eq("campaign_id", id).order("created_at", { ascending: true }).range(from, to);
  const [tpl, account, people, reachable, database, chargeList, publishedBy] = await Promise.all([
    w ? db.from("wa_templates").select("header_type, header_text, header_media_url, body, footer, buttons").eq("id", w.template_id).eq("brand_id", brandId).maybeSingle() : Promise.resolve({ data: null }),
    db.from("wa_accounts").select("display_name").eq("brand_id", brandId).maybeSingle(),
    pages<WaRecipient>(read),
    headCount(db, "wa_contacts", brandId, ["opted_in", true]),
    headCount(db, "wa_contacts", brandId),
    charges(brandId, "whatsapp", id, sentAtOf(campaign)),
    personName(w?.created_by ?? null),
  ]);
  const t = tpl.data as { header_type: WaHeaderType; header_text: string | null; header_media_url: string | null; body: string; footer: string | null; buttons: WaButton[] | null } | null;
  const vars = w?.variables ?? {};
  return {
    campaign,
    canArchive: one.canArchive,
    whatsappLive: AI_MARKETING_LIVE,
    canEdit,
    subject: null,
    previewHtml: null,
    waMessage: t
      ? {
          headerType: t.header_type,
          header: t.header_type === "text" ? (t.header_text ?? "").replace(/\{\{\s*1\s*\}\}/, w?.header_value || "{{1}}") : null,
          headerMedia: t.header_type === "image" ? w?.header_value || t.header_media_url : null,
          body: renderTemplate(t.body, vars, { name: SAMPLE, phone: "" }),
          footer: t.footer,
          buttons: t.buttons ?? [],
        }
      : null,
    sender: { name: (account.data as { display_name?: string } | null)?.display_name || brandName, address: null, replyTo: null },
    publishedBy,
    audienceTags: w?.audience?.tags ?? [],
    excludedTags: [],
    chosen: 0,
    reach: { reachable, database },
    people: (people?.rows ?? []).map(waPerson),
    peopleCapped: people?.capped ?? false,
    billing: { ...billingBase, charges: chargeList, allowance: null },
  };
}
