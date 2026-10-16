import "server-only";
import type { WaButton, WaHeaderType } from "@/lib/whatsapp/types";

// The one connection to Meta's WhatsApp Cloud API — BrandGills' own verified
// WhatsApp Business Account. Brands never get (or need) Meta credentials:
// every send goes out through this module.
//
// Server environment:
//   WHATSAPP_ACCESS_TOKEN          system-user token for BrandGills' Meta app
//   WHATSAPP_PHONE_NUMBER_ID       the shared BrandGills sender number
//   WHATSAPP_BUSINESS_ACCOUNT_ID   the WhatsApp Business Account (templates live here)
//   WHATSAPP_APP_ID                the Meta app id (needed to submit image / video / document headers)
//   WHATSAPP_VERIFY_TOKEN          any secret string, repeated in the Meta webhook setup
//   WHATSAPP_APP_SECRET            verifies webhook signatures
//
// Until the first two are set the suite runs in test mode: everything is
// saved and shown, but messages stay "queued" instead of being delivered.

const GRAPH = "https://graph.facebook.com/v21.0";

export const whatsappConnected = () => !!(process.env.WHATSAPP_ACCESS_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID);
export const whatsappTemplatesConnected = () => !!(process.env.WHATSAPP_ACCESS_TOKEN && process.env.WHATSAPP_BUSINESS_ACCOUNT_ID);

export type ProviderResult = { ok: true; id: string | null } | { ok: false; error: string };

async function call(path: string, init: { method: "GET" | "POST" | "DELETE"; body?: unknown }): Promise<{ ok: true; json: Record<string, unknown> } | { ok: false; error: string }> {
  try {
    const res = await fetch(`${GRAPH}/${path}`, {
      method: init.method,
      headers: { Authorization: `Bearer ${process.env.WHATSAPP_ACCESS_TOKEN}`, "Content-Type": "application/json" },
      body: init.body ? JSON.stringify(init.body) : undefined,
      cache: "no-store",
    });
    const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok) {
      const err = json.error as { message?: string; error_user_msg?: string; code?: number; error_data?: { details?: string } } | undefined;
      const text = err?.error_user_msg || err?.error_data?.details || err?.message || `WhatsApp returned ${res.status}`;
      // The code stays in the text so failures can be grouped by reason later.
      return { ok: false, error: err?.code && !text.includes(String(err.code)) ? `(#${err.code}) ${text}` : text };
    }
    return { ok: true, json };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Could not reach WhatsApp." };
  }
}

function messageId(json: Record<string, unknown>): string | null {
  const first = (json.messages as { id?: string }[] | undefined)?.[0];
  return first?.id ?? null;
}

const sender = (phoneNumberId?: string | null) => phoneNumberId || process.env.WHATSAPP_PHONE_NUMBER_ID;

export interface TemplateSend {
  name: string;
  language: string;
  params: string[];
  /** A text header's {{1}}, or the media link for an image / video / document header. */
  header?: { type: WaHeaderType; value: string; fileName?: string | null } | null;
  /** Values for buttons that need one on every send. */
  buttons?: { index: number; kind: "url" | "copy_code"; value: string }[];
}

/** A pre-approved template: the only kind of message allowed outside the 24-hour reply window. */
export async function sendTemplateMessage(input: { to: string; template: TemplateSend; phoneNumberId?: string | null }): Promise<ProviderResult> {
  const t = input.template;
  const components: Record<string, unknown>[] = [];
  if (t.header?.value) {
    const h = t.header;
    const parameter =
      h.type === "text"
        ? { type: "text", text: h.value }
        : h.type === "document"
          ? { type: "document", document: { link: h.value, ...(h.fileName ? { filename: h.fileName } : {}) } }
          : { type: h.type, [h.type]: { link: h.value } };
    components.push({ type: "header", parameters: [parameter] });
  }
  if (t.params.length) components.push({ type: "body", parameters: t.params.map((text) => ({ type: "text", text })) });
  for (const b of t.buttons ?? []) {
    components.push({
      type: "button",
      sub_type: b.kind === "copy_code" ? "copy_code" : "url",
      index: String(b.index),
      parameters: [b.kind === "copy_code" ? { type: "coupon_code", coupon_code: b.value } : { type: "text", text: b.value }],
    });
  }
  const res = await call(`${sender(input.phoneNumberId)}/messages`, {
    method: "POST",
    body: {
      messaging_product: "whatsapp",
      to: input.to,
      type: "template",
      template: { name: t.name, language: { code: t.language }, components },
    },
  });
  return res.ok ? { ok: true, id: messageId(res.json) } : res;
}

/** Free-form text: only delivered inside the 24-hour reply window. */
export async function sendTextMessage(input: { to: string; body: string; replyTo?: string | null; phoneNumberId?: string | null }): Promise<ProviderResult> {
  const res = await call(`${sender(input.phoneNumberId)}/messages`, {
    method: "POST",
    body: {
      messaging_product: "whatsapp",
      to: input.to,
      type: "text",
      text: { body: input.body, preview_url: true },
      ...(input.replyTo ? { context: { message_id: input.replyTo } } : {}),
    },
  });
  return res.ok ? { ok: true, id: messageId(res.json) } : res;
}

/** A photo, video, voice note or document, by public link (inside the 24-hour window). */
export async function sendMediaMessage(input: {
  to: string;
  type: "image" | "video" | "audio" | "document";
  link: string;
  caption?: string | null;
  fileName?: string | null;
  replyTo?: string | null;
  phoneNumberId?: string | null;
}): Promise<ProviderResult> {
  const media: Record<string, unknown> = { link: input.link };
  if (input.caption && input.type !== "audio") media.caption = input.caption;
  if (input.type === "document" && input.fileName) media.filename = input.fileName;
  const res = await call(`${sender(input.phoneNumberId)}/messages`, {
    method: "POST",
    body: {
      messaging_product: "whatsapp",
      to: input.to,
      type: input.type,
      [input.type]: media,
      ...(input.replyTo ? { context: { message_id: input.replyTo } } : {}),
    },
  });
  return res.ok ? { ok: true, id: messageId(res.json) } : res;
}

/** Reacts to a message with an emoji; an empty emoji removes the reaction. */
export async function sendReaction(input: { to: string; messageId: string; emoji: string; phoneNumberId?: string | null }): Promise<ProviderResult> {
  const res = await call(`${sender(input.phoneNumberId)}/messages`, {
    method: "POST",
    body: { messaging_product: "whatsapp", to: input.to, type: "reaction", reaction: { message_id: input.messageId, emoji: input.emoji } },
  });
  return res.ok ? { ok: true, id: messageId(res.json) } : res;
}

/** The bytes of a file a customer sent (WhatsApp only gives the webhook a media id). */
export async function fetchMedia(mediaId: string): Promise<{ ok: true; body: ArrayBuffer; mime: string } | { ok: false; error: string }> {
  const meta = await call(mediaId, { method: "GET" });
  if (!meta.ok) return meta;
  const url = meta.json.url as string | undefined;
  if (!url) return { ok: false, error: "WhatsApp did not return the file." };
  try {
    const res = await fetch(url, { headers: { Authorization: `Bearer ${process.env.WHATSAPP_ACCESS_TOKEN}` }, cache: "no-store" });
    if (!res.ok) return { ok: false, error: `WhatsApp returned ${res.status}` };
    return { ok: true, body: await res.arrayBuffer(), mime: (meta.json.mime_type as string | undefined) || res.headers.get("content-type") || "application/octet-stream" };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Could not download the file." };
  }
}

/** Uploads a sample file so Meta can review a media header; returns the handle the template needs. */
async function uploadHeaderSample(url: string): Promise<{ ok: true; handle: string } | { ok: false; error: string }> {
  const appId = process.env.WHATSAPP_APP_ID;
  if (!appId) return { ok: false, error: "Image, video and document headers need WHATSAPP_APP_ID on the server." };
  try {
    const file = await fetch(url, { cache: "no-store" });
    if (!file.ok) return { ok: false, error: "The sample file could not be read." };
    const bytes = await file.arrayBuffer();
    const mime = file.headers.get("content-type") || "application/octet-stream";
    const session = await call(`${appId}/uploads?file_length=${bytes.byteLength}&file_type=${encodeURIComponent(mime)}`, { method: "POST" });
    if (!session.ok) return session;
    const res = await fetch(`${GRAPH}/${session.json.id as string}`, {
      method: "POST",
      headers: { Authorization: `OAuth ${process.env.WHATSAPP_ACCESS_TOKEN}`, file_offset: "0" },
      body: bytes,
      cache: "no-store",
    });
    const json = (await res.json().catch(() => ({}))) as { h?: string; error?: { message?: string } };
    if (!res.ok || !json.h) return { ok: false, error: json.error?.message || "The sample file could not be uploaded to WhatsApp." };
    return { ok: true, handle: json.h };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "The sample file could not be uploaded." };
  }
}

/** Submits a template to Meta for review under BrandGills' WhatsApp Business Account. */
export async function registerTemplate(input: {
  name: string;
  category: "marketing" | "utility";
  language: string;
  headerType: WaHeaderType;
  headerText: string | null;
  headerExample: string | null;
  headerMediaUrl: string | null;
  body: string;
  footer: string | null;
  buttons: WaButton[];
  /** One sample value per body variable, in order (Meta requires examples). */
  examples: string[];
  /** Where a tracked website button points: `${trackedBase}{{1}}`. */
  trackedBase: string;
}): Promise<ProviderResult> {
  const components: Record<string, unknown>[] = [];
  if (input.headerType === "text" && input.headerText) {
    components.push({ type: "HEADER", format: "TEXT", text: input.headerText, ...(input.headerExample ? { example: { header_text: [input.headerExample] } } : {}) });
  } else if (input.headerType !== "none" && input.headerType !== "text") {
    if (!input.headerMediaUrl) return { ok: false, error: "Upload a sample file for the header." };
    const sample = await uploadHeaderSample(input.headerMediaUrl);
    if (!sample.ok) return sample;
    components.push({ type: "HEADER", format: input.headerType.toUpperCase(), example: { header_handle: [sample.handle] } });
  }
  components.push({ type: "BODY", text: input.body, ...(input.examples.length ? { example: { body_text: [input.examples] } } : {}) });
  if (input.footer) components.push({ type: "FOOTER", text: input.footer });
  if (input.buttons.length) {
    components.push({
      type: "BUTTONS",
      buttons: input.buttons.map((b) => {
        if (b.type === "quick_reply") return { type: "QUICK_REPLY", text: b.text };
        if (b.type === "phone") return { type: "PHONE_NUMBER", text: b.text, phone_number: b.value };
        if (b.type === "copy_code") return { type: "COPY_CODE", example: b.value };
        if (b.tracked) return { type: "URL", text: b.text, url: `${input.trackedBase}{{1}}`, example: [`${input.trackedBase}sample`] };
        if (b.url_type === "dynamic") return { type: "URL", text: b.text, url: `${b.value}{{1}}`, example: [b.example || `${b.value}sample`] };
        return { type: "URL", text: b.text, url: b.value };
      }),
    });
  }
  const res = await call(`${process.env.WHATSAPP_BUSINESS_ACCOUNT_ID}/message_templates`, {
    method: "POST",
    body: { name: input.name, category: input.category.toUpperCase(), language: input.language, components },
  });
  return res.ok ? { ok: true, id: (res.json.id as string | undefined) ?? null } : res;
}

/** Removes a template from BrandGills' WhatsApp Business Account. */
export async function removeTemplate(providerName: string): Promise<ProviderResult> {
  const res = await call(`${process.env.WHATSAPP_BUSINESS_ACCOUNT_ID}/message_templates?name=${encodeURIComponent(providerName)}`, { method: "DELETE" });
  return res.ok ? { ok: true, id: null } : res;
}

/** Current review status of every template on BrandGills' account, keyed by template name. */
export async function fetchTemplateStatuses(): Promise<Map<string, { status: "pending" | "approved" | "rejected"; reason: string | null }>> {
  const out = new Map<string, { status: "pending" | "approved" | "rejected"; reason: string | null }>();
  let path: string | null = `${process.env.WHATSAPP_BUSINESS_ACCOUNT_ID}/message_templates?fields=name,status,rejected_reason&limit=200`;
  for (let page = 0; path && page < 10; page++) {
    const res: Awaited<ReturnType<typeof call>> = await call(path, { method: "GET" });
    if (!res.ok) break;
    for (const t of (res.json.data as { name: string; status: string; rejected_reason?: string }[] | undefined) ?? []) {
      out.set(t.name, { status: mapTemplateStatus(t.status), reason: t.rejected_reason && t.rejected_reason !== "NONE" ? t.rejected_reason : null });
    }
    const after = (res.json.paging as { cursors?: { after?: string }; next?: string } | undefined);
    path = after?.next && after.cursors?.after ? `${process.env.WHATSAPP_BUSINESS_ACCOUNT_ID}/message_templates?fields=name,status,rejected_reason&limit=200&after=${after.cursors.after}` : null;
  }
  return out;
}

export function mapTemplateStatus(status: string): "pending" | "approved" | "rejected" {
  const s = status.toUpperCase();
  if (s === "APPROVED") return "approved";
  if (s === "REJECTED" || s === "DISABLED" || s === "PAUSED") return "rejected";
  return "pending";
}
