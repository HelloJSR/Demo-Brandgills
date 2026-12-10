// WhatsApp Campaign Suite — types and pure helpers shared by server and client.

export interface WaBusinessHours {
  /** 0 = Sunday … 6 = Saturday. */
  days: number[];
  /** "09:00" */
  open: string;
  close: string;
  tz: string;
}

export interface WaAccount {
  brand_id: string;
  display_name: string;
  about: string | null;
  business_category: string | null;
  status: "active" | "paused";
  sender_mode: "shared" | "dedicated";
  dedicated_requested_at: string | null;
  dedicated_phone: string | null;
  optout_keywords: string[];
  welcome_reply: string | null;
  greeting_enabled: boolean;
  away_enabled: boolean;
  away_message: string | null;
  business_hours: WaBusinessHours | null;
  created_at: string;
}

export interface WaContact {
  id: string;
  name: string | null;
  phone: string;
  tags: string[];
  opted_in: boolean;
  opted_out_at: string | null;
  opt_out_reason: string | null;
  source: "manual" | "import" | "inbound" | "captive_portal";
  addedBy: string | null;
  created_at: string;
}

export type WaHeaderType = "none" | "text" | "image" | "video" | "document";
export type WaButtonType = "quick_reply" | "url" | "phone" | "copy_code";
export interface WaButton {
  type: WaButtonType;
  /** Shown on the button (WhatsApp sets it for a copy-code button). */
  text: string;
  /** url → the link, phone → the number, copy_code → the sample code. */
  value?: string;
  /** A dynamic link ends in a value that changes per send. */
  url_type?: "static" | "dynamic";
  /** Sample full link for a dynamic URL (WhatsApp reviews it). */
  example?: string;
  /** Opens through BrandGills first, so each person's click is recorded. */
  tracked?: boolean;
}

export type WaTemplateStatus = "pending" | "approved" | "rejected";
export interface WaTemplate {
  id: string;
  name: string;
  category: "marketing" | "utility";
  language: string;
  header_type: WaHeaderType;
  header_text: string | null;
  header_media_url: string | null;
  header_media_name: string | null;
  header_example: string | null;
  body: string;
  examples: string[];
  footer: string | null;
  buttons: WaButton[];
  status: WaTemplateStatus;
  rejection_reason: string | null;
  provider_name: string | null;
  created_at: string;
}

export type WaCampaignStatus = "draft" | "scheduled" | "sending" | "sent" | "failed" | "cancelled";
export interface WaCampaignStats {
  total: number;
  pending: number;
  sent: number;
  delivered: number;
  read: number;
  failed: number;
  skipped: number;
  replied: number;
  /** Button clicks, and how many different people clicked. */
  clicks: number;
  clickers: number;
}
export interface WaCampaign {
  id: string;
  name: string;
  description: string | null;
  template_id: string;
  templateName: string;
  audience: { all?: boolean; tags?: string[]; label?: string };
  variables: Record<string, string>;
  header_value: string | null;
  button_values: string[];
  frequency_cap_hours: number | null;
  ab_group_id: string | null;
  ab_variant: "A" | "B" | null;
  status: WaCampaignStatus;
  scheduled_at: string | null;
  started_at: string | null;
  sent_at: string | null;
  total: number;
  resend_count: number;
  last_error: string | null;
  createdByName: string | null;
  created_at: string;
  stats: WaCampaignStats;
}

export type WaRecipientStatus = "pending" | "sent" | "delivered" | "read" | "failed" | "skipped";
export interface WaRecipient {
  id: string;
  contact_id: string | null;
  contact_name: string | null;
  phone: string;
  status: WaRecipientStatus;
  error: string | null;
  replied: boolean;
  replied_at: string | null;
  sent_at: string | null;
  delivered_at: string | null;
  read_at: string | null;
  attempt_count: number;
  last_attempt_at: string | null;
  /** The person can no longer be messaged (opted out since). */
  optedOut: boolean;
}

export interface WaRound {
  id: string;
  round_no: number;
  kind: "initial" | "resend";
  triggeredBy: string | null;
  started_at: string;
  finished_at: string | null;
  attempted: number;
  sent: number;
  delivered: number;
  read: number;
  failed: number;
  skipped: number;
  errors: { title: string; count: number }[];
}

export interface WaButtonClick {
  id: string;
  kind: "quick_reply" | "link";
  button_index: number | null;
  button_text: string;
  phone: string | null;
  name: string | null;
  conversation_id: string | null;
  clicked_at: string;
}

export interface WaLabel {
  id: string;
  name: string;
  color: string;
}

export interface WaQuickReply {
  id: string;
  shortcut: string;
  message: string;
}

export type WaConversationStatus = "open" | "pending" | "resolved";
export interface WaConversation {
  id: string;
  contact: { id: string; name: string | null; phone: string; opted_in: boolean; tags: string[] };
  status: WaConversationStatus;
  assigned_to: string | null;
  assigneeName: string | null;
  labels: string[];
  unread_count: number;
  last_message_at: string;
  last_message_preview: string | null;
  last_message_direction: "in" | "out" | null;
  last_inbound_at: string | null;
  /** "AI active": the AI answers this chat's new messages (migration 0067). */
  ai_enabled?: boolean;
}

export type WaMessageStatus = "queued" | "sent" | "delivered" | "read" | "failed" | "received";
export type WaMediaType = "image" | "video" | "audio" | "document" | "sticker" | "location" | "contacts";
export interface WaMessage {
  id: string;
  direction: "in" | "out";
  kind: "text" | "template" | "note" | "media" | "button";
  body: string;
  status: WaMessageStatus;
  error: string | null;
  campaign_id: string | null;
  template: Pick<WaTemplate, "header_type" | "header_text" | "header_media_url" | "footer" | "buttons"> | null;
  media_type: WaMediaType | null;
  /** Where the browser loads the file from (our bucket, or the media proxy for inbound files). */
  media_src: string | null;
  media_mime: string | null;
  file_name: string | null;
  replyTo: { id: string; body: string; direction: "in" | "out" } | null;
  starred: boolean;
  reaction: string | null;
  customer_reaction: string | null;
  /** WhatsApp knows this message, so it can be reacted to. */
  canReact: boolean;
  senderName: string | null;
  created_at: string;
}

export const WA_LANGUAGES: { value: string; label: string }[] = [
  { value: "en", label: "English" },
  { value: "en_US", label: "English (US)" },
  { value: "en_GB", label: "English (UK)" },
  { value: "hi", label: "Hindi" },
  { value: "ar", label: "Arabic" },
  { value: "ur", label: "Urdu" },
  { value: "bn", label: "Bengali" },
  { value: "mr", label: "Marathi" },
  { value: "gu", label: "Gujarati" },
  { value: "ta", label: "Tamil" },
  { value: "te", label: "Telugu" },
];

export const WA_TEMPLATE_CATEGORIES: { value: "marketing" | "utility"; label: string; desc: string }[] = [
  { value: "marketing", label: "Marketing", desc: "Offers, launches, invites and news" },
  { value: "utility", label: "Utility", desc: "Order, booking and account updates" },
];

/** Starting set, like WhatsApp Business. A brand can add, rename and recolour its own. */
export const WA_DEFAULT_LABELS: { name: string; color: string }[] = [
  { name: "New customer", color: "#2F80ED" },
  { name: "Pending payment", color: "#D9822B" },
  { name: "Order complete", color: "#1A8754" },
  { name: "Follow-up", color: "#7B4FD1" },
];

export const WA_LABEL_COLORS = ["#2F80ED", "#1A8754", "#D9822B", "#C0392B", "#7B4FD1", "#0F9AA8", "#B8860B", "#6B7280"];

export const WA_CONVERSATION_STATUSES: { key: WaConversationStatus; label: string }[] = [
  { key: "open", label: "Open" },
  { key: "pending", label: "Pending" },
  { key: "resolved", label: "Resolved" },
];

export const WA_BUSINESS_CATEGORIES = [
  "Beauty & Personal Care", "Fashion & Apparel", "Food & Beverage", "Health & Fitness", "Electronics", "Home & Living",
  "Travel & Hospitality", "Education", "Professional Services", "Retail", "Other",
];

export const WA_FREQUENCY_CAPS: { value: number; label: string; hint: string }[] = [
  { value: 0, label: "Off", hint: "Send to everyone selected" },
  { value: 24, label: "24 hours", hint: "Recommended: avoids WhatsApp's per-person marketing limit" },
  { value: 72, label: "3 days", hint: "Skip anyone messaged in the last 3 days" },
  { value: 168, label: "7 days", hint: "Skip anyone messaged in the last week" },
];

export const WA_REACTIONS = ["👍", "❤️", "😂", "😮", "😢", "🙏"];

const WINDOW_MS = 24 * 60 * 60 * 1000;

/** WhatsApp lets a business reply freely only within 24 hours of the customer's last message. */
export function replyWindowOpen(lastInboundAt: string | null | undefined, now: number): boolean {
  return !!lastInboundAt && now - new Date(lastInboundAt).getTime() < WINDOW_MS;
}

/** Milliseconds left in the reply window (0 when closed). */
export function replyWindowMsLeft(lastInboundAt: string | null | undefined, now: number): number {
  if (!lastInboundAt) return 0;
  return Math.max(0, WINDOW_MS - (now - new Date(lastInboundAt).getTime()));
}

/** Hours left in the reply window (0 when closed). */
export function replyWindowHoursLeft(lastInboundAt: string | null | undefined, now: number): number {
  return Math.ceil(replyWindowMsLeft(lastInboundAt, now) / 3_600_000);
}

/** Digits only with country code, or null when it can't be a phone number. A 10-digit number gets `defaultDial`. */
export function normalizePhone(raw: string, defaultDial = ""): string | null {
  let digits = raw.replace(/[^\d+]/g, "");
  if (digits.startsWith("+")) digits = digits.slice(1);
  else if (digits.startsWith("00")) digits = digits.slice(2);
  else if (defaultDial && digits.length <= 10) digits = defaultDial.replace(/\D/g, "") + digits.replace(/^0+/, "");
  digits = digits.replace(/\D/g, "");
  return /^[1-9]\d{7,14}$/.test(digits) ? digits : null;
}

/** "+91 98765 43210" for the common lengths, "+<digits>" otherwise. */
export function formatPhone(phone: string): string {
  const d = phone.replace(/\D/g, "");
  if (d.length === 12 && d.startsWith("91")) return `+91 ${d.slice(2, 7)} ${d.slice(7)}`;
  if (d.length === 12 && d.startsWith("971")) return `+971 ${d.slice(3, 5)} ${d.slice(5, 8)} ${d.slice(8)}`;
  if (d.length === 11 && d.startsWith("1")) return `+1 ${d.slice(1, 4)} ${d.slice(4, 7)} ${d.slice(7)}`;
  return `+${d}`;
}

/** The numbered variables a template body uses, e.g. "Hi {{1}}, {{2}} off" → ["1", "2"]. */
export function templateVariables(text: string): string[] {
  const found = new Set<string>();
  for (const m of text.matchAll(/\{\{\s*(\d+)\s*\}\}/g)) found.add(m[1]);
  return Array.from(found).sort((a, b) => Number(a) - Number(b));
}

/** The value a campaign uses for "the contact's own name". */
export const CONTACT_NAME = "{{name}}";

/** Fills {{1}}, {{2}}… A value of "{{name}}" / "{{phone}}" is taken from the contact. */
export function renderTemplate(text: string, variables: Record<string, string>, contact?: { name: string | null; phone: string }): string {
  return text.replace(/\{\{\s*(\d+)\s*\}\}/g, (_, key: string) => resolveVariable(variables[key] ?? "", contact) || `{{${key}}}`);
}

export function resolveVariable(value: string, contact?: { name: string | null; phone: string }): string {
  return value
    .replace(/\{\{\s*(customer[ _]?name|name)\s*\}\}/gi, contact?.name?.trim() || "there")
    .replace(/\{\{\s*(phone|number)\s*\}\}/gi, contact ? formatPhone(contact.phone) : "")
    .trim();
}

/** Template buttons that need a value on every send: a dynamic link ending, or an offer code. Tracked links get theirs automatically. */
export function dynamicButtons(buttons: WaButton[]): { index: number; button: WaButton }[] {
  return buttons
    .map((button, index) => ({ index, button }))
    .filter(({ button }) => !button.tracked && ((button.type === "url" && button.url_type === "dynamic") || button.type === "copy_code"));
}

/** A text header with {{1}}, or any media header, needs a value on every send. */
export function headerNeedsValue(t: Pick<WaTemplate, "header_type" | "header_text">): boolean {
  if (t.header_type === "text") return /\{\{\s*1\s*\}\}/.test(t.header_text ?? "");
  return t.header_type === "image" || t.header_type === "video" || t.header_type === "document";
}

export function emptyStats(): WaCampaignStats {
  return { total: 0, pending: 0, sent: 0, delivered: 0, read: 0, failed: 0, skipped: 0, replied: 0, clicks: 0, clickers: 0 };
}

export const pct = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 100) : 0);

// ---------------------------------------------------------------------------
// Failed and skipped messages, in plain words.
// ---------------------------------------------------------------------------

export interface WaFailure {
  key: string;
  title: string;
  tip: string;
  /** Resending before this many hours have passed will very likely fail again. */
  waitHours?: number;
  resendable: boolean;
}

const FAILURES: (WaFailure & { match: RegExp })[] = [
  { key: "optout", match: /opted out/i, title: "Opted out", tip: "They asked not to receive campaigns (tapped a stop button or sent STOP).", resendable: false },
  { key: "cap", match: /already messaged/i, title: "Skipped by frequency cap", tip: "They got another campaign recently. Safe to resend later.", resendable: true },
  { key: "131049", match: /131049|healthy ecosystem/i, title: "WhatsApp limited marketing messages", tip: "WhatsApp caps how many marketing messages one person gets. Resending usually works after 24 hours.", waitHours: 24, resendable: true },
  { key: "131026", match: /131026|undeliverable|not.*whatsapp/i, title: "Not reachable on WhatsApp", tip: "The number may not use WhatsApp or has an old app. Check the number before resending.", resendable: true },
  { key: "131050", match: /131050|stopped.*marketing/i, title: "Stopped marketing on WhatsApp", tip: "The person turned off marketing messages from businesses in WhatsApp.", resendable: true },
  { key: "131053", match: /131053|media upload/i, title: "Media problem", tip: "The header image or video could not be processed. Use a JPG/PNG under 5MB or an MP4.", resendable: true },
  { key: "template", match: /13200\d|132012|132015|132016|parameter|template/i, title: "Template problem", tip: "The template is paused, or its values don't match. Check the template and its values.", resendable: true },
  { key: "130472", match: /130472|experiment/i, title: "Held back by WhatsApp", tip: "WhatsApp sometimes holds back marketing messages for testing. Resending may work.", resendable: true },
  { key: "131031", match: /131031|locked/i, title: "WhatsApp line needs attention", tip: "BrandGills' WhatsApp line needs attention. Our team has been told; try again later.", resendable: true },
  { key: "rate", match: /rate|throughput|131056|130429/i, title: "Sending too fast", tip: "WhatsApp slowed the sends down. Resend in a few minutes.", resendable: true },
];

export function describeFailure(message: string | null | undefined): WaFailure {
  const msg = String(message || "Unknown error");
  const known = FAILURES.find((f) => f.match.test(msg));
  if (known) return { key: known.key, title: known.title, tip: known.tip, waitHours: known.waitHours, resendable: known.resendable };
  const title = msg.replace(/^\(#\d+\)\s*/, "").slice(0, 80) || "Unknown error";
  return { key: `other:${title}`, title, tip: "See the error for this number.", resendable: true };
}

export const SKIPPED_OPT_OUT = "Skipped: opted out";
export const SKIPPED_FREQUENCY = "Skipped: already messaged recently";

// ---------------------------------------------------------------------------
// {{variables}} in free-text chat messages and quick replies.
// ---------------------------------------------------------------------------

export const CHAT_VARIABLES = ["customer name", "phone", "business name"];

export function chatVariableValues(contact: { name: string | null; phone: string }, businessName: string): Record<string, string> {
  const name = contact.name?.trim() && !/^\+?\d[\d\s-]+$/.test(contact.name.trim()) ? contact.name.trim() : "";
  return { "customer name": name, name, phone: formatPhone(contact.phone), number: formatPhone(contact.phone), "business name": businessName };
}

const CHAT_VAR_RE = /\{\{\s*([a-z][a-z _]*?)\s*\}\}/gi;
const chatKey = (raw: string) => raw.toLowerCase().replace(/_/g, " ").replace(/\s+/g, " ").trim();

/** Variable names in the text that we have no value for. */
export function missingChatVariables(text: string, values: Record<string, string>): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(CHAT_VAR_RE)) {
    const key = chatKey(m[1]);
    if (!values[key] && !out.includes(key)) out.push(key);
  }
  return out;
}

export function fillChatVariables(text: string, values: Record<string, string>): string {
  return text.replace(CHAT_VAR_RE, (whole, raw: string) => values[chatKey(raw)] || whole);
}
