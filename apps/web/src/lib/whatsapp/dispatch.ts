import "server-only";
import { randomBytes } from "crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";
import { sendMediaMessage, sendTemplateMessage, sendTextMessage, whatsappConnected, type ProviderResult, type TemplateSend } from "@/lib/whatsapp/provider";
import {
  SKIPPED_FREQUENCY,
  SKIPPED_OPT_OUT,
  dynamicButtons,
  headerNeedsValue,
  renderTemplate,
  resolveVariable,
  templateVariables,
  type WaButton,
  type WaHeaderType,
} from "@/lib/whatsapp/types";

// Sending: every outbound message is saved first, then handed to the
// WhatsApp line. Without a live line (test mode) it stays "queued" and is
// delivered later by flushQueued().

type Db = SupabaseClient;

/**
 * The client campaign sends run on. Local AI Studio demo (/zz-ai-studio, dev only):
 * the in-memory demo store, so a demo Launch or Resend never touches Supabase.
 */
async function sendDb(): Promise<Db> {
  if (process.env.NODE_ENV !== "production") {
    try {
      const { headers } = await import("next/headers");
      if ((await headers()).get("x-bg-demo") === "ai-studio") {
        const { demoDb } = await import("@/lib/demo/store");
        return demoDb() as unknown as Db;
      }
    } catch {
      // Outside a request (the cron): the real database.
    }
  }
  return createAdminClient();
}

export interface ContactLite {
  id: string;
  name: string | null;
  phone: string;
}
export interface TemplateLite {
  id: string;
  name: string;
  provider_name: string | null;
  language: string;
  body: string;
  header_type: WaHeaderType;
  header_text: string | null;
  header_media_url: string | null;
  header_media_name: string | null;
  buttons: WaButton[] | null;
}
export const TEMPLATE_SEND_COLUMNS = "id, name, provider_name, language, body, header_type, header_text, header_media_url, header_media_name, buttons, status";

const PREVIEW = 120;
/** Most messages one request sends before handing the rest to the next run. */
export const SEND_BATCH = 300;
const CONCURRENCY = 8;

/** Where a tracked website button points; the token is added per person. */
export function trackedLinkBase(): string {
  return `${(process.env.NEXT_PUBLIC_APP_URL || "").replace(/\/+$/, "")}/api/whatsapp/link/`;
}

export async function ensureConversation(db: Db, brandId: string, contactId: string): Promise<string | null> {
  const { data: found } = await db.from("wa_conversations").select("id").eq("brand_id", brandId).eq("contact_id", contactId).maybeSingle();
  if (found) return found.id as string;
  const { data: made } = await db.from("wa_conversations").insert({ brand_id: brandId, contact_id: contactId }).select("id").maybeSingle();
  if (made) return made.id as string;
  // Lost a race with another insert: read it again.
  const { data: again } = await db.from("wa_conversations").select("id").eq("brand_id", brandId).eq("contact_id", contactId).maybeSingle();
  return (again?.id as string | undefined) ?? null;
}

function outcome(res: ProviderResult | null) {
  if (!res) return { status: "queued", error: null, provider_message_id: null };
  return res.ok ? { status: "sent", error: null, provider_message_id: res.id } : { status: "failed", error: res.error, provider_message_id: null };
}

export interface TemplateValues {
  variables: Record<string, string>;
  headerValue?: string | null;
  /** One per button from dynamicButtons(), in that order. */
  buttonValues?: string[];
  /** Token per tracked website button, keyed by the button's position. */
  trackedTokens?: Record<number, string>;
}

/** What WhatsApp is asked to send for this template and person, and the text shown in the inbox. */
export function buildTemplateSend(template: TemplateLite, values: TemplateValues, contact: ContactLite): { send: TemplateSend; body: string } {
  const buttons = template.buttons ?? [];
  const params = templateVariables(template.body).map((key) => resolveVariable(values.variables[key] ?? "", contact) || "-");
  let header: TemplateSend["header"] = null;
  if (headerNeedsValue(template)) {
    const value = template.header_type === "text" ? resolveVariable(values.headerValue ?? "", contact) || "-" : (values.headerValue || template.header_media_url || "").trim();
    if (value) header = { type: template.header_type, value, fileName: template.header_type === "document" ? template.header_media_name : null };
  }
  const buttonParams: NonNullable<TemplateSend["buttons"]> = [];
  dynamicButtons(buttons).forEach(({ index, button }, i) => {
    const value = (values.buttonValues?.[i] ?? "").trim();
    if (value) buttonParams.push({ index, kind: button.type === "copy_code" ? "copy_code" : "url", value });
  });
  buttons.forEach((b, index) => {
    const token = values.trackedTokens?.[index];
    if (b.type === "url" && b.tracked && token) buttonParams.push({ index, kind: "url", value: token });
  });
  return {
    send: { name: template.provider_name || template.name, language: template.language, params, header, buttons: buttonParams.sort((a, b) => a.index - b.index) },
    body: renderTemplate(template.body, values.variables, contact),
  };
}

/** Saves and sends one template message to one contact. */
export async function deliverTemplate(
  db: Db,
  input: { brandId: string; contact: ContactLite; template: TemplateLite; values: TemplateValues; campaignId?: string | null; sentBy?: string | null; phoneNumberId?: string | null },
): Promise<{ status: string; error: string | null; providerMessageId: string | null; conversationId: string | null }> {
  const { brandId, contact, template } = input;
  const conversationId = await ensureConversation(db, brandId, contact.id);
  if (!conversationId) return { status: "failed", error: "Could not open the conversation.", providerMessageId: null, conversationId: null };

  const { send, body } = buildTemplateSend(template, input.values, contact);
  const res = whatsappConnected() ? await sendTemplateMessage({ to: contact.phone, template: send, phoneNumberId: input.phoneNumberId }) : null;
  const out = outcome(res);

  await db.from("wa_messages").insert({
    brand_id: brandId,
    conversation_id: conversationId,
    contact_id: contact.id,
    campaign_id: input.campaignId ?? null,
    template_id: template.id,
    direction: "out",
    kind: "template",
    body,
    payload: send,
    sent_by: input.sentBy ?? null,
    ...out,
  });
  await db
    .from("wa_conversations")
    .update({
      last_message_at: new Date().toISOString(),
      last_message_preview: body.slice(0, PREVIEW),
      last_message_direction: "out",
      ...(input.campaignId ? { source_campaign_id: input.campaignId } : {}),
    })
    .eq("id", conversationId);
  return { status: out.status, error: out.error, providerMessageId: out.provider_message_id, conversationId };
}

async function providerIdOf(db: Db, messageId: string | null | undefined): Promise<string | null> {
  if (!messageId) return null;
  const { data } = await db.from("wa_messages").select("provider_message_id").eq("id", messageId).maybeSingle();
  return (data?.provider_message_id as string | null | undefined) ?? null;
}

/** Sends a failed template message again, with what was saved when it was first sent (no 24-hour window needed). */
export async function resendTemplateMessage(db: Db, input: { brandId: string; messageId: string; phoneNumberId?: string | null }): Promise<{ status: string; error: string | null }> {
  const { data: m } = await db.from("wa_messages").select("id, kind, status, payload, contact:wa_contacts(phone)").eq("id", input.messageId).eq("brand_id", input.brandId).maybeSingle();
  const contact = m ? ((Array.isArray(m.contact) ? m.contact[0] : m.contact) as { phone: string } | null) : null;
  if (!m || m.kind !== "template" || m.status !== "failed" || !m.payload || !contact) return { status: "failed", error: "This message can't be sent again." };
  const res = whatsappConnected() ? await sendTemplateMessage({ to: contact.phone, template: m.payload as TemplateSend, phoneNumberId: input.phoneNumberId }) : null;
  const out = outcome(res);
  await db.from("wa_messages").update(out).eq("id", m.id);
  return { status: out.status, error: out.error };
}

/** Saves and sends a free-form reply (the caller has checked the 24-hour window). */
export async function deliverText(
  db: Db,
  input: { brandId: string; conversationId: string; contact: ContactLite; body: string; replyToId?: string | null; sentBy?: string | null; phoneNumberId?: string | null },
): Promise<{ status: string; error: string | null }> {
  const replyTo = await providerIdOf(db, input.replyToId);
  const res = whatsappConnected() ? await sendTextMessage({ to: input.contact.phone, body: input.body, replyTo, phoneNumberId: input.phoneNumberId }) : null;
  const out = outcome(res);
  await db.from("wa_messages").insert({
    brand_id: input.brandId,
    conversation_id: input.conversationId,
    contact_id: input.contact.id,
    direction: "out",
    kind: "text",
    body: input.body,
    reply_to_id: input.replyToId ?? null,
    sent_by: input.sentBy ?? null,
    ...out,
  });
  await db
    .from("wa_conversations")
    .update({ last_message_at: new Date().toISOString(), last_message_preview: input.body.slice(0, PREVIEW), last_message_direction: "out", unread_count: 0 })
    .eq("id", input.conversationId);
  return { status: out.status, error: out.error };
}

const MEDIA_PREVIEW: Record<string, string> = { image: "Photo", video: "Video", audio: "Voice message", document: "Document" };

/** Saves and sends a photo, video, voice note or document that already sits in the wa-media bucket. */
export async function deliverMedia(
  db: Db,
  input: {
    brandId: string;
    conversationId: string;
    contact: ContactLite;
    type: "image" | "video" | "audio" | "document";
    url: string;
    mime: string;
    fileName: string | null;
    caption: string;
    replyToId?: string | null;
    sentBy?: string | null;
    phoneNumberId?: string | null;
  },
): Promise<{ status: string; error: string | null }> {
  const replyTo = await providerIdOf(db, input.replyToId);
  const res = whatsappConnected()
    ? await sendMediaMessage({ to: input.contact.phone, type: input.type, link: input.url, caption: input.caption, fileName: input.fileName, replyTo, phoneNumberId: input.phoneNumberId })
    : null;
  const out = outcome(res);
  await db.from("wa_messages").insert({
    brand_id: input.brandId,
    conversation_id: input.conversationId,
    contact_id: input.contact.id,
    direction: "out",
    kind: "media",
    body: input.caption,
    media_type: input.type,
    media_url: input.url,
    media_mime: input.mime,
    file_name: input.fileName,
    reply_to_id: input.replyToId ?? null,
    sent_by: input.sentBy ?? null,
    ...out,
  });
  await db
    .from("wa_conversations")
    .update({ last_message_at: new Date().toISOString(), last_message_preview: (input.caption || MEDIA_PREVIEW[input.type]).slice(0, PREVIEW), last_message_direction: "out", unread_count: 0 })
    .eq("id", input.conversationId);
  return { status: out.status, error: out.error };
}

async function pool<T>(items: T[], worker: (item: T) => Promise<void>) {
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(CONCURRENCY, items.length) }, async () => {
      while (next < items.length) await worker(items[next++]);
    }),
  );
}

// ---------------------------------------------------------------------------
// Campaigns
// ---------------------------------------------------------------------------

interface RecipientRow {
  id: string;
  contact_id: string | null;
  contact_name: string | null;
  phone: string;
  attempt_count: number;
}

/** Opens a new send round for a campaign: the first send, or a resend. */
export async function startRound(campaignId: string, brandId: string, kind: "initial" | "resend", triggeredBy?: string | null): Promise<string | null> {
  const admin = await sendDb();
  const { data: last } = await admin.from("wa_campaign_rounds").select("round_no").eq("campaign_id", campaignId).order("round_no", { ascending: false }).limit(1).maybeSingle();
  const { data } = await admin
    .from("wa_campaign_rounds")
    .insert({ campaign_id: campaignId, brand_id: brandId, round_no: ((last?.round_no as number | undefined) ?? 0) + 1, kind, triggered_by: triggeredBy ?? null })
    .select("id")
    .maybeSingle();
  return (data?.id as string | undefined) ?? null;
}

async function openRound(admin: Db, campaignId: string, brandId: string, triggeredBy?: string | null): Promise<string | null> {
  const { data } = await admin.from("wa_campaign_rounds").select("id").eq("campaign_id", campaignId).is("finished_at", null).order("round_no", { ascending: false }).limit(1).maybeSingle();
  if (data) return data.id as string;
  const { count } = await admin.from("wa_campaign_rounds").select("id", { count: "exact", head: true }).eq("campaign_id", campaignId);
  return startRound(campaignId, brandId, count ? "resend" : "initial", triggeredBy);
}

/**
 * Sends a campaign to the recipients still waiting, up to SEND_BATCH per call.
 * Returns how many are still waiting (0 = finished). The caller has checked
 * that the campaign belongs to the brand being worked in.
 */
export async function runCampaign(campaignId: string, sentBy?: string | null): Promise<{ error?: string; sent: number; failed: number; skipped: number; remaining: number }> {
  const admin = await sendDb();
  const none = { sent: 0, failed: 0, skipped: 0, remaining: 0 };
  const { data: campaign } = await admin
    .from("wa_campaigns")
    .select("id, brand_id, template_id, variables, header_value, button_values, frequency_cap_hours, status, started_at")
    .eq("id", campaignId)
    .maybeSingle();
  if (!campaign) return { error: "Campaign not found.", ...none };
  if (campaign.status === "cancelled") return none;
  const brandId = campaign.brand_id as string;

  const [{ data: template }, { data: account }] = await Promise.all([
    admin.from("wa_templates").select(TEMPLATE_SEND_COLUMNS).eq("id", campaign.template_id).maybeSingle(),
    admin.from("wa_accounts").select("status, phone_number_id").eq("brand_id", brandId).maybeSingle(),
  ]);
  if (!template || template.status !== "approved") return { error: "The template isn't approved yet.", ...none };
  if (!account || account.status !== "active") return { error: "WhatsApp is paused for this brand.", ...none };
  const tpl = template as unknown as TemplateLite;

  // Waiting = never tried in this round (a resend clears last_attempt_at).
  const waiting = () => admin.from("wa_campaign_recipients").select("id", { count: "exact", head: true }).eq("campaign_id", campaignId).eq("status", "pending").is("last_attempt_at", null);
  const { data: rows } = await admin
    .from("wa_campaign_recipients")
    .select("id, contact_id, contact_name, phone, attempt_count")
    .eq("campaign_id", campaignId)
    .eq("status", "pending")
    .is("last_attempt_at", null)
    .order("created_at")
    .limit(SEND_BATCH);
  // Claim the rows first, so two runs at the same moment (this page and the timer) never send to the same person twice.
  const picked = (rows ?? []) as RecipientRow[];
  const mine = new Set<string>();
  for (let i = 0; i < picked.length; i += 100) {
    const { data: claimed } = await admin
      .from("wa_campaign_recipients")
      .update({ last_attempt_at: new Date().toISOString() })
      .in("id", picked.slice(i, i + 100).map((r) => r.id))
      .eq("status", "pending")
      .is("last_attempt_at", null)
      .select("id");
    for (const r of (claimed ?? []) as { id: string }[]) mine.add(r.id);
  }
  const batch = picked.filter((r) => mine.has(r.id));

  const roundId = await openRound(admin, campaignId, brandId, sentBy);
  await admin
    .from("wa_campaigns")
    .update({ status: "sending", started_at: (campaign.started_at as string | null) ?? new Date().toISOString(), last_error: null })
    .eq("id", campaignId);

  const phones = batch.map((r) => r.phone);
  // Make sure everybody has a contact (and so a chat thread), and find out who opted out.
  const contacts = new Map<string, { id: string; name: string | null; phone: string; opted_in: boolean }>();
  if (phones.length) {
    await admin.from("wa_contacts").upsert(
      batch.map((r) => ({ brand_id: brandId, phone: r.phone, name: r.contact_name, source: "import" })),
      { onConflict: "brand_id,phone", ignoreDuplicates: true },
    );
    const { data: found } = await admin.from("wa_contacts").select("id, name, phone, opted_in").eq("brand_id", brandId).in("phone", phones);
    for (const c of (found ?? []) as { id: string; name: string | null; phone: string; opted_in: boolean }[]) contacts.set(c.phone, c);
  }
  // Frequency cap: anyone another campaign reached in the last N hours is skipped.
  const capped = new Set<string>();
  const cap = campaign.frequency_cap_hours as number | null;
  if (cap && phones.length) {
    const since = new Date(Date.now() - cap * 3_600_000).toISOString();
    const { data: recent } = await admin
      .from("wa_campaign_recipients")
      .select("phone")
      .eq("brand_id", brandId)
      .neq("campaign_id", campaignId)
      .in("phone", phones)
      .in("status", ["sent", "delivered", "read"])
      .gte("sent_at", since);
    for (const r of (recent ?? []) as { phone: string }[]) capped.add(r.phone);
  }

  const trackedButtons = (tpl.buttons ?? []).map((b, index) => ({ b, index })).filter(({ b }) => b.type === "url" && b.tracked);
  let sent = 0;
  let failed = 0;
  let skipped = 0;

  await pool(batch, async (r) => {
    const now = new Date().toISOString();
    const contact = contacts.get(r.phone);
    const skipReason = !contact ? "The contact could not be saved." : !contact.opted_in ? SKIPPED_OPT_OUT : capped.has(r.phone) ? SKIPPED_FREQUENCY : null;
    if (skipReason || !contact) {
      const status = contact ? "skipped" : "failed";
      if (status === "skipped") skipped++;
      else failed++;
      await admin.from("wa_campaign_recipients").update({ status, error: skipReason, attempt_count: r.attempt_count + 1, last_attempt_at: now }).eq("id", r.id);
      if (roundId) await admin.from("wa_campaign_attempts").upsert({ brand_id: brandId, campaign_id: campaignId, round_id: roundId, recipient_id: r.id, status, error: skipReason }, { onConflict: "round_id,recipient_id" });
      return;
    }

    const trackedTokens: Record<number, string> = {};
    if (trackedButtons.length) {
      const links = trackedButtons.map(({ b, index }) => {
        const token = randomBytes(9).toString("base64url");
        trackedTokens[index] = token;
        return { token, brand_id: brandId, campaign_id: campaignId, recipient_id: r.id, phone: r.phone, button_index: index, button_text: b.text, destination: b.value ?? "" };
      });
      await admin.from("wa_tracked_links").insert(links);
    }

    const out = await deliverTemplate(admin, {
      brandId,
      contact: { id: contact.id, name: contact.name ?? r.contact_name, phone: contact.phone },
      template: tpl,
      values: {
        variables: (campaign.variables ?? {}) as Record<string, string>,
        headerValue: campaign.header_value as string | null,
        buttonValues: (campaign.button_values ?? []) as string[],
        trackedTokens,
      },
      campaignId,
      sentBy,
      phoneNumberId: account.phone_number_id as string | null,
    });

    if (out.status === "queued") {
      // Test mode: it goes out (and gets its attempt row) when the line is connected.
      await admin.from("wa_campaign_recipients").update({ contact_id: contact.id, attempt_count: r.attempt_count + 1, last_attempt_at: now, error: null }).eq("id", r.id);
      sent++;
      return;
    }
    const ok = out.status === "sent";
    if (ok) sent++;
    else failed++;
    await admin
      .from("wa_campaign_recipients")
      .update({
        contact_id: contact.id,
        status: ok ? "sent" : "failed",
        provider_message_id: out.providerMessageId,
        error: ok ? null : out.error,
        sent_at: ok ? now : null,
        attempt_count: r.attempt_count + 1,
        last_attempt_at: now,
      })
      .eq("id", r.id);
    if (roundId) {
      await admin.from("wa_campaign_attempts").upsert(
        { brand_id: brandId, campaign_id: campaignId, round_id: roundId, recipient_id: r.id, provider_message_id: out.providerMessageId, status: ok ? "sent" : "failed", error: ok ? null : out.error },
        { onConflict: "round_id,recipient_id" },
      );
    }
  });

  const { count: remaining } = await waiting();
  if (!remaining) {
    const now = new Date().toISOString();
    const { count: reached } = await admin.from("wa_campaign_recipients").select("id", { count: "exact", head: true }).eq("campaign_id", campaignId).in("status", ["pending", "sent", "delivered", "read"]);
    await admin.from("wa_campaigns").update({ status: reached ? "sent" : "failed", sent_at: now, last_error: reached ? null : "No message could be sent." }).eq("id", campaignId);
    if (roundId) await admin.from("wa_campaign_rounds").update({ finished_at: now }).eq("id", roundId);
  }
  return { sent, failed, skipped, remaining: remaining ?? 0 };
}

/** Delivers messages that were saved while the WhatsApp line was offline. */
export async function flushQueued(db: Db, limit = 150): Promise<number> {
  if (!whatsappConnected()) return 0;
  const { data: rows } = await db
    .from("wa_messages")
    .select("id, kind, body, payload, contact_id, brand_id, campaign_id, media_type, media_url, file_name")
    .eq("direction", "out")
    .eq("status", "queued")
    .neq("kind", "note")
    .order("created_at")
    .limit(limit);
  type Queued = { id: string; kind: string; body: string; payload: TemplateSend | null; contact_id: string; brand_id: string; campaign_id: string | null; media_type: string | null; media_url: string | null; file_name: string | null };
  const queued = (rows ?? []) as Queued[];
  if (!queued.length) return 0;
  const [{ data: contacts }, { data: accounts }] = await Promise.all([
    db.from("wa_contacts").select("id, phone, opted_in").in("id", Array.from(new Set(queued.map((m) => m.contact_id)))),
    db.from("wa_accounts").select("brand_id, phone_number_id, status").in("brand_id", Array.from(new Set(queued.map((m) => m.brand_id)))),
  ]);
  const contactById = new Map(((contacts ?? []) as { id: string; phone: string; opted_in: boolean }[]).map((c) => [c.id, c]));
  const accountByBrand = new Map(((accounts ?? []) as { brand_id: string; phone_number_id: string | null; status: string }[]).map((a) => [a.brand_id, a]));

  let sent = 0;
  await pool(queued, async (m) => {
    const contact = contactById.get(m.contact_id);
    const account = accountByBrand.get(m.brand_id);
    if (!contact || !account || account.status !== "active") return;
    const now = new Date().toISOString();
    if (!contact.opted_in) {
      await db.from("wa_messages").update({ status: "failed", error: SKIPPED_OPT_OUT }).eq("id", m.id);
      if (m.campaign_id) await db.from("wa_campaign_recipients").update({ status: "skipped", error: SKIPPED_OPT_OUT }).eq("campaign_id", m.campaign_id).eq("phone", contact.phone).eq("status", "pending");
      return;
    }
    const res =
      m.kind === "template" && m.payload
        ? await sendTemplateMessage({ to: contact.phone, template: { ...m.payload, params: m.payload.params ?? [] }, phoneNumberId: account.phone_number_id })
        : m.kind === "media" && m.media_url && m.media_type
          ? await sendMediaMessage({ to: contact.phone, type: m.media_type as "image" | "video" | "audio" | "document", link: m.media_url, caption: m.body, fileName: m.file_name, phoneNumberId: account.phone_number_id })
          : await sendTextMessage({ to: contact.phone, body: m.body, phoneNumberId: account.phone_number_id });
    const out = outcome(res);
    await db.from("wa_messages").update(out).eq("id", m.id);
    if (m.campaign_id) {
      await db
        .from("wa_campaign_recipients")
        .update({ status: res.ok ? "sent" : "failed", provider_message_id: out.provider_message_id, error: out.error, sent_at: res.ok ? now : null, last_attempt_at: now })
        .eq("campaign_id", m.campaign_id)
        .eq("phone", contact.phone)
        .eq("status", "pending");
    }
    if (res.ok) sent++;
  });
  return sent;
}
