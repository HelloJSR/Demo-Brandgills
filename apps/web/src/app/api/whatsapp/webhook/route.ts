import { createHmac, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { deliverText } from "@/lib/whatsapp/dispatch";
import { maybeAiReply } from "@/lib/whatsapp/ai-reply";
import type { WaBusinessHours } from "@/lib/whatsapp/types";
import { mapTemplateStatus } from "@/lib/whatsapp/provider";

// Meta calls this for BrandGills' WhatsApp Business Account: customer
// replies, delivery receipts (sent / delivered / read / failed) and template
// review results. Set it as the webhook URL in the Meta app, with
// WHATSAPP_VERIFY_TOKEN as the verify token.

export const dynamic = "force-dynamic";

type Db = ReturnType<typeof createAdminClient>;
type ContactRow = { id: string; brand_id: string; name: string | null; phone: string };

export async function GET(request: Request) {
  const url = new URL(request.url);
  const token = process.env.WHATSAPP_VERIFY_TOKEN;
  if (token && url.searchParams.get("hub.mode") === "subscribe" && url.searchParams.get("hub.verify_token") === token) {
    return new NextResponse(url.searchParams.get("hub.challenge") ?? "", { status: 200 });
  }
  return NextResponse.json({ error: "Forbidden" }, { status: 403 });
}

function signatureOk(raw: string, header: string | null): boolean {
  const secret = process.env.WHATSAPP_APP_SECRET;
  if (!secret) return false;
  if (!header?.startsWith("sha256=")) return false;
  const expected = Buffer.from(createHmac("sha256", secret).update(raw).digest("hex"));
  const given = Buffer.from(header.slice(7));
  return expected.length === given.length && timingSafeEqual(expected, given);
}

const RANK: Record<string, number> = { queued: 0, pending: 0, sent: 1, delivered: 2, read: 3 };

async function applyStatus(db: Db, s: { id?: string; status?: string; errors?: { code?: number; title?: string; message?: string; error_data?: { details?: string } }[] }) {
  if (!s.id || !s.status) return;
  const now = new Date().toISOString();
  const err = s.errors?.[0];
  const reason = err ? `${err.code ? `(#${err.code}) ` : ""}${err.error_data?.details || err.title || err.message || "WhatsApp could not deliver this message."}` : "WhatsApp could not deliver this message.";

  const { data: msg } = await db.from("wa_messages").select("id, status").eq("provider_message_id", s.id).maybeSingle();
  if (msg) {
    if (s.status === "failed") await db.from("wa_messages").update({ status: "failed", error: reason }).eq("id", msg.id);
    // Receipts can arrive out of order: never move a message backwards.
    else if (RANK[s.status] !== undefined && RANK[s.status] > (RANK[msg.status as string] ?? -1)) await db.from("wa_messages").update({ status: s.status, error: null }).eq("id", msg.id);
  }

  // The same receipt moves the campaign recipient and that round's attempt.
  for (const table of ["wa_campaign_recipients", "wa_campaign_attempts"] as const) {
    const { data: row } = await db.from(table).select("id, status").eq("provider_message_id", s.id).maybeSingle();
    if (!row) continue;
    if (s.status === "failed") {
      await db.from(table).update({ status: "failed", error: reason }).eq("id", row.id);
    } else if (RANK[s.status] !== undefined && RANK[s.status] > (RANK[row.status as string] ?? -1)) {
      await db
        .from(table)
        .update({ status: s.status, error: null, ...(s.status === "delivered" ? { delivered_at: now } : {}), ...(s.status === "read" ? { read_at: now } : {}) })
        .eq("id", row.id);
    }
  }
}

const MEDIA_TYPES = ["image", "video", "audio", "document", "sticker"];

interface Inbound {
  kind: "text" | "media" | "button";
  body: string;
  preview: string;
  mediaType: string | null;
  mediaId: string | null;
  mime: string | null;
  fileName: string | null;
}

function readInbound(m: Record<string, unknown>): Inbound {
  const type = String(m.type ?? "");
  const base = { mediaType: null, mediaId: null, mime: null, fileName: null };
  if (type === "text") {
    const body = String((m.text as { body?: string } | undefined)?.body ?? "");
    return { kind: "text", body, preview: body, ...base };
  }
  if (type === "button") {
    const body = String((m.button as { text?: string } | undefined)?.text ?? "");
    return { kind: "button", body, preview: body, ...base };
  }
  if (type === "interactive") {
    const i = m.interactive as { button_reply?: { title?: string }; list_reply?: { title?: string } } | undefined;
    const body = String(i?.button_reply?.title ?? i?.list_reply?.title ?? "");
    return { kind: "button", body, preview: body, ...base };
  }
  if (MEDIA_TYPES.includes(type)) {
    const media = (m[type] ?? {}) as { id?: string; mime_type?: string; caption?: string; filename?: string };
    const label = type === "image" ? "Photo" : type === "video" ? "Video" : type === "audio" ? "Voice message" : type === "sticker" ? "Sticker" : "Document";
    const body = String(media.caption ?? "");
    return { kind: "media", body, preview: body || label, mediaType: type, mediaId: media.id ?? null, mime: media.mime_type ?? null, fileName: media.filename ?? null };
  }
  if (type === "location") {
    const l = (m.location ?? {}) as { latitude?: number; longitude?: number; name?: string; address?: string };
    const body = [l.name, l.address, l.latitude !== undefined ? `https://maps.google.com/?q=${l.latitude},${l.longitude}` : ""].filter(Boolean).join("\n");
    return { kind: "media", body, preview: "Location", ...base, mediaType: "location" };
  }
  if (type === "contacts") {
    const list = (m.contacts ?? []) as { name?: { formatted_name?: string }; phones?: { phone?: string }[] }[];
    const body = list.map((c) => [c.name?.formatted_name, c.phones?.[0]?.phone].filter(Boolean).join(" · ")).join("\n");
    return { kind: "media", body, preview: "Contact", ...base, mediaType: "contacts" };
  }
  return { kind: "text", body: "Unsupported message. View it on the phone.", preview: "Unsupported message", ...base };
}

/** Is it outside the brand's business hours right now? */
function isAway(hours: WaBusinessHours | null): boolean {
  if (!hours?.days?.length || !hours.open || !hours.close) return false;
  let parts: Intl.DateTimeFormatPart[];
  try {
    parts = new Intl.DateTimeFormat("en-GB", { timeZone: hours.tz || "UTC", weekday: "short", hour: "2-digit", minute: "2-digit", hour12: false }).formatToParts(new Date());
  } catch {
    return false;
  }
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  const day = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(get("weekday"));
  const time = `${get("hour")}:${get("minute")}`;
  return !hours.days.includes(day) || time < hours.open || time >= hours.close;
}

const STOP_BUTTON = /^(stop|unsubscribe|not interested|no thanks|opt out|stop promotions)$/i;

async function applyInbound(db: Db, m: Record<string, unknown>, phoneNumberId: string | null, profileName: string | null) {
  const from = String(m.from ?? "").replace(/\D/g, "");
  if (!from) return;
  const providerId = String(m.id ?? "");
  const context = (m.context as { id?: string } | undefined)?.id ?? null;

  // A reaction is not a message of its own: it lands on the message it reacts to.
  if (m.type === "reaction") {
    const r = m.reaction as { message_id?: string; emoji?: string } | undefined;
    if (r?.message_id) await db.from("wa_messages").update({ customer_reaction: r.emoji || null }).eq("provider_message_id", r.message_id);
    return;
  }
  if (providerId) {
    const { data: dupe } = await db.from("wa_messages").select("id").eq("provider_message_id", providerId).maybeSingle();
    if (dupe) return;
  }

  // Which brand is this for? A dedicated number belongs to one brand. On the
  // shared BrandGills line, the reply goes to the brand that messaged this
  // person most recently.
  let brandId: string | null = null;
  if (phoneNumberId) {
    const { data: owner } = await db.from("wa_accounts").select("brand_id").eq("phone_number_id", phoneNumberId).maybeSingle();
    brandId = (owner?.brand_id as string | undefined) ?? null;
  }
  let contact: ContactRow | null = null;
  if (brandId) {
    const { data } = await db.from("wa_contacts").select("id, brand_id, name, phone").eq("brand_id", brandId).eq("phone", from).maybeSingle();
    contact = data as ContactRow | null;
    if (!contact) {
      const { data: made } = await db.from("wa_contacts").insert({ brand_id: brandId, phone: from, name: profileName, source: "inbound" }).select("id, brand_id, name, phone").maybeSingle();
      contact = made as ContactRow | null;
    }
  } else {
    const { data: last } = await db
      .from("wa_messages")
      .select("brand_id, contact_id, contact:wa_contacts!inner(id, brand_id, name, phone)")
      .eq("direction", "out")
      .eq("contact.phone", from)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    const c = last ? ((Array.isArray(last.contact) ? last.contact[0] : last.contact) as ContactRow | null) : null;
    if (c) {
      contact = c;
      brandId = c.brand_id;
    }
  }
  if (!contact || !brandId) return;

  const inbound = readInbound(m);
  const body = inbound.body.slice(0, 4000);
  const now = new Date().toISOString();
  const [{ data: conv }, { data: account }, { data: quoted }, { data: recipient }] = await Promise.all([
    db.from("wa_conversations").select("id, unread_count, last_inbound_at").eq("brand_id", brandId).eq("contact_id", contact.id).maybeSingle(),
    db.from("wa_accounts").select("display_name, about, status, phone_number_id, optout_keywords, welcome_reply, greeting_enabled, away_enabled, away_message, business_hours").eq("brand_id", brandId).maybeSingle(),
    context ? db.from("wa_messages").select("id").eq("provider_message_id", context).maybeSingle() : Promise.resolve({ data: null }),
    // The campaign this person was last reached by (within 30 days): their reply counts for it.
    db
      .from("wa_campaign_recipients")
      .select("id, campaign_id, replied")
      .eq("brand_id", brandId)
      .eq("phone", from)
      .gte("sent_at", new Date(Date.now() - 30 * 86_400_000).toISOString())
      .order("sent_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);

  let conversationId = conv?.id as string | undefined;
  if (!conversationId) {
    const { data: made } = await db.from("wa_conversations").insert({ brand_id: brandId, contact_id: contact.id }).select("id").maybeSingle();
    conversationId = made?.id as string | undefined;
  }
  if (!conversationId) return;

  await db.from("wa_messages").insert({
    brand_id: brandId,
    conversation_id: conversationId,
    contact_id: contact.id,
    campaign_id: (recipient?.campaign_id as string | undefined) ?? null,
    direction: "in",
    kind: inbound.kind,
    body,
    status: "received",
    provider_message_id: providerId || null,
    media_type: inbound.mediaType,
    media_id: inbound.mediaId,
    media_mime: inbound.mime,
    file_name: inbound.fileName,
    reply_to_id: (quoted?.id as string | undefined) ?? null,
  });
  await db
    .from("wa_conversations")
    .update({
      status: "open",
      unread_count: Number(conv?.unread_count ?? 0) + 1,
      last_message_at: now,
      last_message_preview: inbound.preview.slice(0, 120),
      last_message_direction: "in",
      last_inbound_at: now,
    })
    .eq("id", conversationId);
  if (profileName && !contact.name) await db.from("wa_contacts").update({ name: profileName }).eq("id", contact.id);

  if (recipient) {
    if (!recipient.replied) await db.from("wa_campaign_recipients").update({ replied: true, replied_at: now }).eq("id", recipient.id);
    // A tap on one of the template's quick-reply buttons: record who tapped what.
    if (inbound.kind === "button" && body) {
      await db.from("wa_button_clicks").insert({
        brand_id: brandId,
        campaign_id: recipient.campaign_id,
        recipient_id: recipient.id,
        conversation_id: conversationId,
        kind: "quick_reply",
        button_text: body.slice(0, 60),
        phone: from,
      });
    }
  }

  const word = body.trim().toUpperCase();
  const keywords = ((account?.optout_keywords as string[] | null) ?? ["STOP"]).map((k) => k.toUpperCase());
  if (keywords.includes(word) || (inbound.kind === "button" && STOP_BUTTON.test(body.trim()))) {
    await db
      .from("wa_contacts")
      .update({ opted_in: false, opted_out_at: now, opt_out_reason: inbound.kind === "button" ? `Tapped "${body.trim().slice(0, 40)}"` : `Sent ${word.slice(0, 20)}` })
      .eq("id", contact.id);
    return;
  }
  if (word === "START") {
    await db.from("wa_contacts").update({ opted_in: true, opted_out_at: null, opt_out_reason: null }).eq("id", contact.id);
  }

  if (account?.status !== "active") return;
  // Away message outside business hours (at most once every 12 hours per person); otherwise the greeting on a first message.
  const away = (account.away_message as string | null)?.trim();
  const greeting = (account.welcome_reply as string | null)?.trim();
  const lastInbound = conv?.last_inbound_at ? new Date(conv.last_inbound_at as string).getTime() : 0;
  let auto: string | null = null;
  if (account.away_enabled && away && isAway(account.business_hours as WaBusinessHours | null) && Date.now() - lastInbound > 12 * 3_600_000) auto = away;
  else if (account.greeting_enabled !== false && greeting && !lastInbound) auto = greeting;
  if (auto) {
    const text = auto.replace(/\{\{\s*(customer[ _]?name|name)\s*\}\}/gi, contact.name || profileName || "there");
    await deliverText(db, { brandId, conversationId, contact, body: text, phoneNumberId: account.phone_number_id as string | null });
    await db.from("wa_conversations").update({ unread_count: Number(conv?.unread_count ?? 0) + 1 }).eq("id", conversationId);
  } else if (inbound.kind !== "button" && body.trim()) {
    // "AI active" on this chat: the AI answers the customer's message.
    await maybeAiReply(db, {
      brandId,
      conversationId,
      contact,
      phoneNumberId: account.phone_number_id as string | null,
      brandName: (account.display_name as string | null)?.trim() || "our business",
      about: (account.about as string | null)?.trim() || null,
    });
  }
}

export async function POST(request: Request) {
  const raw = await request.text();
  if (!signatureOk(raw, request.headers.get("x-hub-signature-256"))) return NextResponse.json({ error: "Bad signature" }, { status: 401 });

  let payload: { entry?: { changes?: { field?: string; value?: Record<string, unknown> }[] }[] };
  try {
    payload = JSON.parse(raw);
  } catch {
    return NextResponse.json({ error: "Bad payload" }, { status: 400 });
  }

  const db = createAdminClient();
  for (const entry of payload.entry ?? []) {
    for (const change of entry.changes ?? []) {
      const value = change.value ?? {};
      try {
        if (change.field === "message_template_status_update") {
          const name = String(value.message_template_name ?? "");
          if (name) await db.from("wa_templates").update({ status: mapTemplateStatus(String(value.event ?? "")), rejection_reason: (value.reason as string | undefined) && value.reason !== "NONE" ? String(value.reason) : null }).eq("provider_name", name);
          continue;
        }
        const phoneNumberId = ((value.metadata as { phone_number_id?: string } | undefined)?.phone_number_id ?? null) as string | null;
        const dedicated = phoneNumberId && phoneNumberId !== process.env.WHATSAPP_PHONE_NUMBER_ID ? phoneNumberId : null;
        for (const s of (value.statuses as Record<string, unknown>[] | undefined) ?? []) await applyStatus(db, s);
        const names = new Map(((value.contacts as { wa_id?: string; profile?: { name?: string } }[] | undefined) ?? []).map((c) => [c.wa_id ?? "", c.profile?.name ?? null]));
        for (const m of (value.messages as Record<string, unknown>[] | undefined) ?? []) await applyInbound(db, m, dedicated, names.get(String(m.from ?? "")) ?? null);
      } catch (e) {
        console.error("[whatsapp webhook]", e);
      }
    }
  }
  // Always 200 once the signature checks out, or Meta keeps retrying the batch.
  return NextResponse.json({ ok: true });
}
