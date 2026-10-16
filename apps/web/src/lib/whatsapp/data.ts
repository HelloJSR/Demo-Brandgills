import "server-only";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  describeFailure,
  emptyStats,
  type WaAccount,
  type WaButton,
  type WaButtonClick,
  type WaCampaign,
  type WaCampaignStats,
  type WaContact,
  type WaConversation,
  type WaLabel,
  type WaMessage,
  type WaQuickReply,
  type WaRecipient,
  type WaRound,
  type WaTemplate,
} from "@/lib/whatsapp/types";

// Read side of the WhatsApp suite. Everything goes through the signed-in
// session (RLS: the brand and its workspace team), except people's names.

export const getWaAccount = cache(async (brandId: string): Promise<WaAccount | null> => {
  const supabase = await createClient();
  const { data, error } = await supabase.from("wa_accounts").select("*").eq("brand_id", brandId).maybeSingle();
  if (error || !data) return null;
  const a = data as WaAccount;
  return { ...a, optout_keywords: a.optout_keywords ?? [], greeting_enabled: a.greeting_enabled ?? true, away_enabled: a.away_enabled ?? false, away_message: a.away_message ?? null, business_hours: a.business_hours ?? null };
});

/** Which database update is still missing: "0065" (nothing yet), "0066" (pro features), or null when ready. */
export const waMissingMigration = cache(async (): Promise<"0065" | "0066" | null> => {
  const supabase = await createClient();
  // A real read, not a HEAD count: the client reports a missing table on a HEAD request as "no rows", not as an error.
  const { error } = await supabase.from("wa_accounts").select("brand_id").limit(1);
  if (error) return "0065";
  const { error: pro } = await supabase.from("wa_campaign_recipients").select("id").limit(1);
  return pro ? "0066" : null;
});

async function peopleNames(ids: string[]): Promise<Map<string, string>> {
  if (!ids.length) return new Map();
  const { data } = await createAdminClient().from("profiles").select("id, full_name, business_name, username").in("id", ids);
  return new Map(((data ?? []) as { id: string; full_name: string | null; business_name: string | null; username: string | null }[]).map((p) => [p.id, p.full_name || p.business_name || p.username || "Team member"]));
}
const ids = (list: (string | null | undefined)[]) => Array.from(new Set(list.filter((x): x is string => !!x)));

export async function getWaContacts(brandId: string): Promise<WaContact[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("wa_contacts")
    .select("id, name, phone, tags, opted_in, opted_out_at, opt_out_reason, source, created_by, created_at")
    .eq("brand_id", brandId)
    .order("created_at", { ascending: false })
    .limit(5000);
  const rows = (data ?? []) as (Omit<WaContact, "addedBy"> & { created_by: string | null })[];
  const names = await peopleNames(ids(rows.map((r) => r.created_by)));
  return rows.map(({ created_by, ...r }) => ({ ...r, tags: r.tags ?? [], addedBy: created_by ? (names.get(created_by) ?? null) : null }));
}

export interface WaContactSend {
  campaignId: string;
  name: string;
  status: string;
  sentAt: string | null;
}
/** Which campaigns were sent to each number. */
export async function getWaContactSends(brandId: string): Promise<Record<string, WaContactSend[]>> {
  const supabase = await createClient();
  const [{ data: rows }, { data: campaigns }] = await Promise.all([
    supabase.from("wa_campaign_recipients").select("campaign_id, phone, status, sent_at").eq("brand_id", brandId).neq("status", "pending").order("sent_at", { ascending: false }).limit(20000),
    supabase.from("wa_campaigns").select("id, name").eq("brand_id", brandId),
  ]);
  const nameOf = new Map(((campaigns ?? []) as { id: string; name: string }[]).map((c) => [c.id, c.name]));
  const out: Record<string, WaContactSend[]> = {};
  for (const r of (rows ?? []) as { campaign_id: string; phone: string; status: string; sent_at: string | null }[]) {
    const name = nameOf.get(r.campaign_id);
    if (!name) continue;
    (out[r.phone] ??= []).push({ campaignId: r.campaign_id, name, status: r.status, sentAt: r.sent_at });
  }
  return out;
}

const TEMPLATE_COLUMNS = "id, name, category, language, header_type, header_text, header_media_url, header_media_name, header_example, body, examples, footer, buttons, status, rejection_reason, provider_name, created_at";
type TemplateRow = Omit<WaTemplate, "buttons" | "examples"> & { buttons: WaButton[] | null; examples: string[] | null };
const toTemplate = (t: TemplateRow): WaTemplate => ({ ...t, header_type: t.header_type ?? "none", buttons: t.buttons ?? [], examples: t.examples ?? [] });

export async function getWaTemplates(brandId: string): Promise<WaTemplate[]> {
  const supabase = await createClient();
  const { data } = await supabase.from("wa_templates").select(TEMPLATE_COLUMNS).eq("brand_id", brandId).order("created_at", { ascending: false });
  return ((data ?? []) as TemplateRow[]).map(toTemplate);
}

type RecipientStatRow = { campaign_id: string; status: string; replied: boolean };

function tally(rows: RecipientStatRow[], clicks: { campaign_id: string | null; phone: string | null }[]): Map<string, WaCampaignStats> {
  const out = new Map<string, WaCampaignStats>();
  const of = (id: string) => {
    let s = out.get(id);
    if (!s) out.set(id, (s = emptyStats()));
    return s;
  };
  for (const r of rows) {
    const s = of(r.campaign_id);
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
  const people = new Map<string, Set<string>>();
  for (const c of clicks) {
    if (!c.campaign_id) continue;
    of(c.campaign_id).clicks++;
    const set = people.get(c.campaign_id) ?? new Set<string>();
    if (c.phone) set.add(c.phone);
    people.set(c.campaign_id, set);
  }
  for (const [id, set] of people) of(id).clickers = set.size;
  return out;
}

const CAMPAIGN_COLUMNS =
  "id, name, description, template_id, audience, variables, header_value, button_values, frequency_cap_hours, ab_group_id, ab_variant, status, scheduled_at, started_at, sent_at, total, resend_count, last_error, created_by, created_at";
type CampaignRow = Omit<WaCampaign, "templateName" | "stats" | "createdByName"> & { created_by: string | null };

export async function getWaCampaigns(brandId: string): Promise<WaCampaign[]> {
  const supabase = await createClient();
  const [{ data: campaigns }, { data: templates }, { data: rows }, { data: clicks }] = await Promise.all([
    supabase.from("wa_campaigns").select(CAMPAIGN_COLUMNS).eq("brand_id", brandId).order("created_at", { ascending: false }).limit(200),
    supabase.from("wa_templates").select("id, name").eq("brand_id", brandId),
    supabase.from("wa_campaign_recipients").select("campaign_id, status, replied").eq("brand_id", brandId).limit(50000),
    supabase.from("wa_button_clicks").select("campaign_id, phone").eq("brand_id", brandId).limit(50000),
  ]);
  const list = (campaigns ?? []) as CampaignRow[];
  const nameOf = new Map(((templates ?? []) as { id: string; name: string }[]).map((t) => [t.id, t.name]));
  const stats = tally((rows ?? []) as RecipientStatRow[], (clicks ?? []) as { campaign_id: string | null; phone: string | null }[]);
  const names = await peopleNames(ids(list.map((c) => c.created_by)));
  return list.map(({ created_by, ...c }) => ({
    ...c,
    audience: c.audience ?? { all: true },
    variables: c.variables ?? {},
    button_values: c.button_values ?? [],
    resend_count: c.resend_count ?? 0,
    templateName: nameOf.get(c.template_id) ?? "Deleted template",
    createdByName: created_by ? (names.get(created_by) ?? null) : null,
    stats: stats.get(c.id) ?? emptyStats(),
  }));
}

export interface WaCampaignDetail {
  campaign: WaCampaign;
  template: WaTemplate | null;
  recipients: WaRecipient[];
  rounds: WaRound[];
  clicks: WaButtonClick[];
  /** The other half of an A/B test. */
  sibling: WaCampaign | null;
  /** Hour of day (0–23, the viewer's clock is applied in the browser) → reads, across all the brand's campaigns. */
  readTimes: string[];
}

export async function getWaCampaign(brandId: string, id: string): Promise<WaCampaignDetail | null> {
  const all = await getWaCampaigns(brandId);
  const campaign = all.find((c) => c.id === id);
  if (!campaign) return null;
  const supabase = await createClient();
  const [{ data: template }, { data: recipientRows }, { data: roundRows }, { data: attemptRows }, { data: clickRows }, { data: reads }] = await Promise.all([
    supabase.from("wa_templates").select(TEMPLATE_COLUMNS).eq("id", campaign.template_id).maybeSingle(),
    supabase
      .from("wa_campaign_recipients")
      .select("id, contact_id, contact_name, phone, status, error, replied, replied_at, sent_at, delivered_at, read_at, attempt_count, last_attempt_at")
      .eq("campaign_id", id)
      .order("created_at")
      .limit(20000),
    supabase.from("wa_campaign_rounds").select("id, round_no, kind, triggered_by, started_at, finished_at").eq("campaign_id", id).order("round_no"),
    supabase.from("wa_campaign_attempts").select("round_id, status, error").eq("campaign_id", id).limit(50000),
    supabase.from("wa_button_clicks").select("id, kind, button_index, button_text, phone, conversation_id, recipient_id, clicked_at").eq("campaign_id", id).order("clicked_at", { ascending: false }).limit(5000),
    supabase.from("wa_campaign_recipients").select("read_at").eq("brand_id", brandId).not("read_at", "is", null).order("read_at", { ascending: false }).limit(5000),
  ]);

  const rawRecipients = (recipientRows ?? []) as Omit<WaRecipient, "optedOut">[];
  const contactIds = ids(rawRecipients.map((r) => r.contact_id));
  const optedOut = new Set<string>();
  for (let i = 0; i < contactIds.length; i += 150) {
    const { data } = await supabase.from("wa_contacts").select("id").in("id", contactIds.slice(i, i + 150)).eq("opted_in", false);
    for (const c of (data ?? []) as { id: string }[]) optedOut.add(c.id);
  }
  const recipients: WaRecipient[] = rawRecipients.map((r) => ({ ...r, optedOut: !!r.contact_id && optedOut.has(r.contact_id) }));
  const recipientById = new Map(recipients.map((r) => [r.id, r]));

  const rounds = (roundRows ?? []) as { id: string; round_no: number; kind: "initial" | "resend"; triggered_by: string | null; started_at: string; finished_at: string | null }[];
  const names = await peopleNames(ids(rounds.map((r) => r.triggered_by)));
  const attempts = (attemptRows ?? []) as { round_id: string; status: string; error: string | null }[];

  return {
    campaign,
    template: template ? toTemplate(template as TemplateRow) : null,
    recipients,
    rounds: rounds.map((r) => {
      const mine = attempts.filter((a) => a.round_id === r.id);
      const errors = new Map<string, number>();
      for (const a of mine) if (a.status === "failed" || a.status === "skipped") errors.set(describeFailure(a.error).title, (errors.get(describeFailure(a.error).title) ?? 0) + 1);
      const reached = mine.filter((a) => a.status === "sent" || a.status === "delivered" || a.status === "read");
      return {
        id: r.id,
        round_no: r.round_no,
        kind: r.kind,
        triggeredBy: r.triggered_by ? (names.get(r.triggered_by) ?? null) : null,
        started_at: r.started_at,
        finished_at: r.finished_at,
        attempted: mine.length,
        sent: reached.length,
        delivered: mine.filter((a) => a.status === "delivered" || a.status === "read").length,
        read: mine.filter((a) => a.status === "read").length,
        failed: mine.filter((a) => a.status === "failed").length,
        skipped: mine.filter((a) => a.status === "skipped").length,
        errors: Array.from(errors, ([title, count]) => ({ title, count })).sort((a, b) => b.count - a.count),
      };
    }),
    clicks: ((clickRows ?? []) as (Omit<WaButtonClick, "name"> & { recipient_id: string | null })[]).map(({ recipient_id, ...c }) => ({
      ...c,
      name: recipient_id ? (recipientById.get(recipient_id)?.contact_name ?? null) : null,
    })),
    sibling: campaign.ab_group_id ? (all.find((c) => c.ab_group_id === campaign.ab_group_id && c.id !== id) ?? null) : null,
    readTimes: ((reads ?? []) as { read_at: string }[]).map((r) => r.read_at),
  };
}

export async function getWaLabels(brandId: string): Promise<WaLabel[]> {
  const supabase = await createClient();
  const { data } = await supabase.from("wa_labels").select("id, name, color").eq("brand_id", brandId).order("created_at");
  return (data ?? []) as WaLabel[];
}

export async function getWaQuickReplies(brandId: string): Promise<WaQuickReply[]> {
  const supabase = await createClient();
  const { data } = await supabase.from("wa_quick_replies").select("id, shortcut, message").eq("brand_id", brandId).order("shortcut");
  return (data ?? []) as WaQuickReply[];
}

/** Which chats have "AI active", and whether the database has the column yet (migration 0067). */
export async function getWaAiFlags(brandId: string): Promise<{ supported: boolean; on: Set<string> }> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("wa_conversations").select("id").eq("brand_id", brandId).eq("ai_enabled", true).limit(2000);
  if (error) return { supported: false, on: new Set() };
  return { supported: true, on: new Set(((data ?? []) as { id: string }[]).map((r) => r.id)) };
}

export async function getWaConversations(brandId: string): Promise<WaConversation[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("wa_conversations")
    .select("id, status, assigned_to, labels, unread_count, last_message_at, last_message_preview, last_message_direction, last_inbound_at, contact:wa_contacts(id, name, phone, opted_in, tags)")
    .eq("brand_id", brandId)
    .order("last_message_at", { ascending: false })
    .limit(1000);
  type Row = Omit<WaConversation, "contact" | "assigneeName"> & { contact: WaConversation["contact"] | WaConversation["contact"][] | null };
  const rows = ((data ?? []) as unknown as Row[]).filter((r) => r.contact);
  const names = await peopleNames(ids(rows.map((r) => r.assigned_to)));
  return rows.map((r) => ({
    ...r,
    labels: r.labels ?? [],
    contact: (Array.isArray(r.contact) ? r.contact[0] : r.contact) as WaConversation["contact"],
    assigneeName: r.assigned_to ? (names.get(r.assigned_to) ?? "Team member") : null,
  }));
}

type MessageRow = {
  id: string;
  direction: "in" | "out";
  kind: WaMessage["kind"];
  body: string;
  status: WaMessage["status"];
  error: string | null;
  campaign_id: string | null;
  template_id: string | null;
  sent_by: string | null;
  media_type: WaMessage["media_type"];
  media_url: string | null;
  media_id: string | null;
  media_mime: string | null;
  file_name: string | null;
  reply_to_id: string | null;
  starred: boolean | null;
  reaction: string | null;
  customer_reaction: string | null;
  provider_message_id: string | null;
  created_at: string;
};

export async function getWaMessages(brandId: string, conversationId: string): Promise<WaMessage[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("wa_messages")
    .select("id, direction, kind, body, status, error, campaign_id, template_id, sent_by, media_type, media_url, media_id, media_mime, file_name, reply_to_id, starred, reaction, customer_reaction, provider_message_id, created_at")
    .eq("brand_id", brandId)
    .eq("conversation_id", conversationId)
    .eq("hidden", false)
    .order("created_at", { ascending: false })
    .limit(500);
  const rows = ((data ?? []) as MessageRow[]).reverse();
  const templateIds = ids(rows.map((r) => r.template_id));
  const [names, { data: templates }] = await Promise.all([
    peopleNames(ids(rows.map((r) => r.sent_by))),
    templateIds.length ? supabase.from("wa_templates").select("id, header_type, header_text, header_media_url, footer, buttons").in("id", templateIds) : Promise.resolve({ data: [] }),
  ]);
  type T = { id: string; header_type: WaTemplate["header_type"] | null; header_text: string | null; header_media_url: string | null; footer: string | null; buttons: WaButton[] | null };
  const templateOf = new Map(((templates ?? []) as T[]).map((t) => [t.id, t]));
  const byId = new Map(rows.map((r) => [r.id, r]));
  return rows.map((r) => {
    const t = r.template_id ? templateOf.get(r.template_id) : undefined;
    const quoted = r.reply_to_id ? byId.get(r.reply_to_id) : undefined;
    return {
      id: r.id,
      direction: r.direction,
      kind: r.kind,
      body: r.body,
      status: r.status,
      error: r.error,
      campaign_id: r.campaign_id,
      template: t ? { header_type: t.header_type ?? "none", header_text: t.header_text, header_media_url: t.header_media_url, footer: t.footer, buttons: t.buttons ?? [] } : null,
      media_type: r.media_type,
      media_src: r.media_url ?? (r.media_id ? `/api/whatsapp/media/${r.id}` : null),
      media_mime: r.media_mime,
      file_name: r.file_name,
      replyTo: quoted ? { id: quoted.id, body: quoted.body || (quoted.media_type ? "Attachment" : ""), direction: quoted.direction } : null,
      starred: !!r.starred,
      reaction: r.reaction,
      customer_reaction: r.customer_reaction,
      canReact: !!r.provider_message_id && r.kind !== "note",
      senderName: r.sent_by ? (names.get(r.sent_by) ?? null) : null,
      created_at: r.created_at,
    };
  });
}

export interface WaOverview {
  contacts: number;
  optedIn: number;
  templates: number;
  templatesApproved: number;
  templatesPending: number;
  conversations: number;
  openChats: number;
  unread: number;
  totals: WaCampaignStats;
  /** Messages per day for the last 14 days, oldest first. */
  daily: { day: string; label: string; sent: number; received: number }[];
}

export async function getWaOverview(brandId: string): Promise<WaOverview> {
  const supabase = await createClient();
  // Days are UTC, like the stored timestamps.
  const today = new Date();
  const since = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() - 13));
  const [{ data: contacts }, { data: templates }, { data: conversations }, { data: messages }] = await Promise.all([
    supabase.from("wa_contacts").select("opted_in").eq("brand_id", brandId).limit(20000),
    supabase.from("wa_templates").select("status").eq("brand_id", brandId),
    supabase.from("wa_conversations").select("status, unread_count").eq("brand_id", brandId).limit(5000),
    supabase.from("wa_messages").select("direction, status, kind, contact_id, created_at").eq("brand_id", brandId).neq("kind", "note").limit(50000),
  ]);
  const msgs = (messages ?? []) as { direction: string; status: string; contact_id: string; created_at: string }[];
  const totals = emptyStats();
  const repliers = new Set<string>();
  const byDay = new Map<string, { sent: number; received: number }>();
  for (const m of msgs) {
    const key = m.created_at.slice(0, 10);
    const d = byDay.get(key) ?? { sent: 0, received: 0 };
    if (m.direction === "in") {
      repliers.add(m.contact_id);
      d.received++;
    } else {
      totals.total++;
      if (m.status === "queued") totals.pending++;
      else if (m.status === "failed") totals.failed++;
      else {
        totals.sent++;
        d.sent++;
        if (m.status === "delivered" || m.status === "read") totals.delivered++;
        if (m.status === "read") totals.read++;
      }
    }
    byDay.set(key, d);
  }
  totals.replied = repliers.size;
  const daily = Array.from({ length: 14 }, (_, i) => {
    const d = new Date(since.getTime() + i * 86_400_000);
    const key = d.toISOString().slice(0, 10);
    return { day: key, label: d.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }), ...(byDay.get(key) ?? { sent: 0, received: 0 }) };
  });
  const cs = (contacts ?? []) as { opted_in: boolean }[];
  const ts = (templates ?? []) as { status: string }[];
  const cv = (conversations ?? []) as { status: string; unread_count: number }[];
  return {
    contacts: cs.length,
    optedIn: cs.filter((c) => c.opted_in).length,
    templates: ts.length,
    templatesApproved: ts.filter((t) => t.status === "approved").length,
    templatesPending: ts.filter((t) => t.status === "pending").length,
    conversations: cv.length,
    openChats: cv.filter((c) => c.status !== "resolved").length,
    unread: cv.reduce((s, c) => s + (c.unread_count ?? 0), 0),
    totals,
    daily,
  };
}
