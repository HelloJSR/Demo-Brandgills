// WiFi Marketing (captive portal): shapes and helpers shared by the brand
// pages, the public login page and the server actions. No server imports here.

import type { PosterDesign } from "@/lib/wifi/upgrades";

export const WIFI_BASE = "/brand/wifi";

export type WifiFieldType = "phone" | "text" | "long" | "number" | "date" | "dropdown" | "choice" | "checks" | "yesno";
export type WifiFieldMode = "Required" | "Optional" | "Off";

export interface WifiField {
  id: string;
  label: string;
  type: WifiFieldType;
  mode: WifiFieldMode;
  options?: string[];
  /** Mobile, name, e-mail and birthday: saved in their own columns. */
  builtin?: boolean;
  /** The mobile number: always asked, cannot be removed. */
  locked?: boolean;
}

export const FIELD_TYPES: { value: WifiFieldType; label: string }[] = [
  { value: "text", label: "Short answer" },
  { value: "long", label: "Long answer" },
  { value: "number", label: "Number" },
  { value: "date", label: "Date" },
  { value: "dropdown", label: "Dropdown" },
  { value: "choice", label: "One choice" },
  { value: "checks", label: "Several choices" },
  { value: "yesno", label: "Yes / No" },
];
export const TYPES_WITH_OPTIONS: WifiFieldType[] = ["dropdown", "choice", "checks"];

export const DEFAULT_FIELDS: WifiField[] = [
  { id: "mobile", label: "Mobile number", type: "phone", mode: "Required", builtin: true, locked: true },
  { id: "name", label: "Your name", type: "text", mode: "Required", builtin: true },
  { id: "email", label: "E-mail", type: "text", mode: "Optional", builtin: true },
  { id: "birthday", label: "Birthday", type: "date", mode: "Optional", builtin: true },
  { id: "q1", label: "How did you hear about us?", type: "choice", mode: "Optional", options: ["Instagram", "Google Maps", "A friend", "Walking by"] },
];
const BUILTIN_IDS = ["mobile", "name", "email", "birthday"];

/** Whatever is stored, back to a safe list: the mobile number first and always required. */
export function cleanFields(raw: unknown): WifiField[] {
  const list = Array.isArray(raw) ? raw : [];
  const out: WifiField[] = [];
  const seen = new Set<string>();
  for (const r of list) {
    if (!r || typeof r !== "object") continue;
    const f = r as Partial<WifiField>;
    const id = String(f.id ?? "").replace(/[^a-z0-9_]/gi, "").slice(0, 24);
    if (!id || seen.has(id)) continue;
    const builtin = BUILTIN_IDS.includes(id);
    const def = DEFAULT_FIELDS.find((d) => d.id === id);
    const type = builtin ? def!.type : FIELD_TYPES.some((t) => t.value === f.type) ? (f.type as WifiFieldType) : "text";
    const mode: WifiFieldMode = id === "mobile" ? "Required" : f.mode === "Required" || f.mode === "Off" ? f.mode : "Optional";
    const label = String(f.label ?? def?.label ?? "").trim().slice(0, 120) || def?.label || "";
    if (!label) continue;
    const options = TYPES_WITH_OPTIONS.includes(type)
      ? Array.from(new Set((Array.isArray(f.options) ? f.options : []).map((o) => String(o).trim().slice(0, 60)).filter(Boolean))).slice(0, 12)
      : undefined;
    if (options && options.length < 2) continue;
    seen.add(id);
    out.push({ id, label, type, mode, ...(options ? { options } : {}), ...(builtin ? { builtin: true } : {}), ...(id === "mobile" ? { locked: true } : {}) });
    if (out.length >= 20) break;
  }
  for (const d of DEFAULT_FIELDS.filter((x) => x.builtin)) if (!seen.has(d.id)) out.push({ ...d, mode: d.id === "mobile" ? "Required" : "Off" });
  const mobile = out.find((f) => f.id === "mobile")!;
  return [mobile, ...out.filter((f) => f.id !== "mobile")];
}

export interface WifiSettings {
  fields: WifiField[];
  welcome_title: string | null;
  welcome_text: string | null;
  session_hours: number;
  remember_days: number;
  after_connect: "google_review" | "instagram" | "website" | "nothing";
  after_url: string | null;
}
export const DEFAULT_SETTINGS: WifiSettings = {
  fields: DEFAULT_FIELDS,
  welcome_title: null,
  welcome_text: null,
  session_hours: 2,
  remember_days: 30,
  after_connect: "nothing",
  after_url: null,
};
export const SESSION_CHOICES = [1, 2, 4, 8, 24];
export const REMEMBER_CHOICES = [0, 7, 30, 90];
export const AFTER_CONNECT: { value: WifiSettings["after_connect"]; label: string }[] = [
  { value: "google_review", label: "Ask for a Google review" },
  { value: "instagram", label: "Follow us on Instagram" },
  { value: "website", label: "Visit our website" },
  { value: "nothing", label: "Nothing" },
];

export const ROUTERS = ["TP-Link Omada", "MikroTik", "UniFi", "Cisco Meraki", "Other"];

export interface WifiOutlet {
  id: string;
  code: string;
  name: string;
  city: string | null;
  ssid: string;
  wifi_password: string | null;
  router: string;
  active: boolean;
  created_at: string;
  /** Router setup steps ticked in the setup guide (0–4). Migration 0091. */
  setup_steps?: number;
  /** The saved poster design. Migration 0091. */
  poster?: PosterDesign | null;
}

export interface WifiGuest {
  id: string;
  mobile: string;
  name: string | null;
  email: string | null;
  birthday: string | null;
  answers: Record<string, { label: string; value: string }>;
  consent_offers: boolean;
  visits: number;
  first_outlet_id: string | null;
  last_outlet_id: string | null;
  first_seen: string;
  last_seen: string;
  /** The brand's own labels and note. Migration 0091. */
  tags?: string[];
  note?: string | null;
  /** Archived: hidden from the list, groups and offers until restored. Migration 0107. */
  archived_at?: string | null;
}

export type OfferTrigger = "first_visit" | "no_visit" | "nth_visit" | "birthday";
export type OfferChannel = "whatsapp" | "sms" | "email";
export interface WifiOffer {
  id: string;
  name: string;
  trigger: OfferTrigger;
  trigger_n: number | null;
  channel: OfferChannel;
  message: string;
  active: boolean;
  created_at: string;
}
export const OFFER_TRIGGERS: { value: OfferTrigger; label: string; needsN?: "days" | "visits" }[] = [
  { value: "first_visit", label: "After the first visit" },
  { value: "no_visit", label: "When they haven't visited for…", needsN: "days" },
  { value: "nth_visit", label: "On every Nth visit", needsN: "visits" },
  { value: "birthday", label: "On their birthday" },
];
export const OFFER_CHANNELS: { value: OfferChannel; label: string }[] = [
  { value: "whatsapp", label: "WhatsApp" },
  { value: "sms", label: "SMS" },
  { value: "email", label: "E-mail" },
];
export function offerWhen(o: Pick<WifiOffer, "trigger" | "trigger_n">): string {
  if (o.trigger === "no_visit") return `No visit in ${o.trigger_n ?? 30} days`;
  if (o.trigger === "nth_visit") return `Every ${ordinal(o.trigger_n ?? 5)} visit`;
  if (o.trigger === "birthday") return "On their birthday";
  return "After the first visit";
}
export function ordinal(n: number): string {
  const s = ["th", "st", "nd", "rd"], v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

/** Guests an offer would go to today (only those who allowed offers). */
export function offerReach(o: Pick<WifiOffer, "trigger" | "trigger_n">, guests: Pick<WifiGuest, "consent_offers" | "visits" | "last_seen" | "birthday">[], now = Date.now()): number {
  const ok = guests.filter((g) => g.consent_offers);
  if (o.trigger === "birthday") return ok.filter((g) => !!g.birthday).length;
  if (o.trigger === "no_visit") return ok.filter((g) => now - new Date(g.last_seen).getTime() >= (o.trigger_n ?? 30) * 86400000).length;
  if (o.trigger === "nth_visit") return ok.filter((g) => (o.trigger_n ?? 0) > 0 && (g.visits + 1) % (o.trigger_n ?? 1) === 0).length;
  return ok.filter((g) => g.visits === 1).length;
}

export interface WifiReminder {
  id: string;
  on_date: string;
  note: string;
}

// --- store codes and the WiFi QR -------------------------------------------

export const STORE_CODE_RE = /^[A-Z]{1,3}-[0-9]{4}$/;
export function storeCodePrefix(name: string): string {
  const words = name.normalize("NFKD").replace(/[^A-Za-z\s]/g, " ").split(/\s+/).filter(Boolean);
  return (words.map((w) => w[0]).join("").toUpperCase().slice(0, 3) || "ST");
}

const qrEsc = (s: string) => s.replace(/([\\;,:"])/g, "\\$1");
/** The standard WiFi QR text phone cameras understand: it offers to join that network. */
export function wifiQrText(o: Pick<WifiOutlet, "ssid" | "wifi_password">): string {
  return o.wifi_password ? `WIFI:T:WPA;S:${qrEsc(o.ssid)};P:${qrEsc(o.wifi_password)};;` : `WIFI:T:nopass;S:${qrEsc(o.ssid)};;`;
}
export const portalPath = (code: string) => `/wifi/${code}`;

/** "DD/MM" from what a guest typed ("16/11", "16-11", "16 11", "2000-11-16"). */
export function cleanBirthday(raw: string): string | null {
  const s = raw.trim();
  if (!s) return null;
  let d: number, m: number;
  const iso = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (iso) [d, m] = [+iso[3], +iso[2]];
  else {
    const p = s.match(/^(\d{1,2})\s*[\/\-. ]\s*(\d{1,2})/);
    if (!p) return null;
    [d, m] = [+p[1], +p[2]];
  }
  if (m < 1 || m > 12 || d < 1 || d > 31) return null;
  return `${String(d).padStart(2, "0")}/${String(m).padStart(2, "0")}`;
}

export const maskMobile = (m: string) => (m.length > 6 ? `+${m.slice(0, m.length - 9 > 0 ? m.length - 9 : 2)} ••• ${m.slice(-4)}` : `+${m}`);
export const initials = (name: string | null, fallback = "G") =>
  (name ?? "").trim().split(/\s+/).filter(Boolean).map((w) => w[0]).join("").slice(0, 2).toUpperCase() || fallback;
