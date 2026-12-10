import "server-only";
import { revalidatePath } from "next/cache";
import { demoGr, demoWifi, type DemoGr, type DemoWifi } from "@/lib/demo/captive-data";
import { seedStudio } from "@/lib/demo/studio-data";

// The local demos' own little database (dev only): the Captive Portal demo (/zz-captive)
// and the AI Studio demo (/zz-ai-studio). It starts from sample data and keeps every
// change in server memory, so saves in the demos really stick (until the dev server
// restarts or "Reset demo" is pressed). It never touches Supabase.

type Row = Record<string, unknown>;
type Store = { wifi: DemoWifi; gr: DemoGr; studio: Record<string, Row[]>; seeded: number };
const g = globalThis as unknown as { __bgDemoStore?: Store };
const MAX_AGE = 12 * 3_600_000;

export function demoStore(): Store {
  const s = g.__bgDemoStore;
  // Sample dates are built around "now": re-seed after a while so they stay fresh.
  if (s && Date.now() - s.seeded < MAX_AGE) return s;
  const now = Date.now();
  g.__bgDemoStore = { wifi: demoWifi(now), gr: demoGr(now), studio: seedStudio(now), seeded: now };
  return g.__bgDemoStore;
}

/** Puts one demo (or both) back to its sample data. */
export function resetDemoStore(which: "captive" | "studio" | "all" = "all") {
  const s = demoStore();
  const now = Date.now();
  if (which !== "studio") {
    s.wifi = demoWifi(now);
    s.gr = demoGr(now);
  }
  if (which !== "captive") s.studio = seedStudio(now);
}

// ---------------------------------------------------------------------------
// A tiny stand-in for the Supabase query builder, over the store. It covers what the
// demo pages and their actions use: select (with count/head) / insert / update /
// upsert / delete with eq, neq, in, gt, gte, lt, lte, like, is, not … is, contains,
// overlaps, order, limit, range, single and maybeSingle, plus rpc.
// ---------------------------------------------------------------------------

/** The rows behind each table. Single-row tables (settings, connection) are a one-item list. */
function table(name: string): { rows: Row[]; single?: (r: Row) => void } {
  const s = demoStore();
  switch (name) {
    case "wifi_outlets": return { rows: s.wifi.outlets as unknown as Row[] };
    case "wifi_offers": return { rows: s.wifi.offers as unknown as Row[] };
    case "wifi_reminders": return { rows: s.wifi.reminders as unknown as Row[] };
    case "wifi_guests": return { rows: s.wifi.guests as unknown as Row[] };
    case "wifi_segments": return { rows: s.wifi.segments as unknown as Row[] };
    case "wifi_offer_sends": return { rows: s.wifi.sends as unknown as Row[] };
    case "wifi_settings": return { rows: [s.wifi.settings as unknown as Row], single: (r) => (s.wifi.settings = r as unknown as DemoWifi["settings"]) };
    case "gr_reviews": return { rows: s.gr.reviews as unknown as Row[] };
    case "gr_locations": return { rows: s.gr.locations as unknown as Row[] };
    case "gr_requests": return { rows: s.gr.requests as unknown as Row[] };
    case "gr_feedback": return { rows: s.gr.feedback as unknown as Row[] };
    case "gr_settings": return { rows: [s.gr.settings as unknown as Row], single: (r) => (s.gr.settings = r as unknown as DemoGr["settings"]) };
    case "gr_connections": return { rows: [s.gr.connection as unknown as Row], single: (r) => (s.gr.connection = r as unknown as DemoGr["connection"]) };
    default: return { rows: (s.studio[name] ??= []) };
  }
}

/** What a new row starts with, like the database defaults. */
function defaults(name: string, now: string): Row {
  switch (name) {
    case "wifi_outlets": return { active: true, router: "Other", setup_steps: 0, poster: null, created_at: now, city: null, wifi_password: null };
    case "wifi_offers": return { active: true, created_at: now };
    case "wifi_segments": return { filters: null };
    case "wifi_offer_sends": return { status: "sent", used_at: null, created_at: now };
    case "gr_locations": return { google_name: null, address: null, place_id: null, review_url: null, lat: null, lng: null, rating: null, total_reviews: 0, poster: null, active: true, synced_at: null };
    case "gr_requests": return { status: "queued", created_at: now };
    case "email_contacts": return { tags: [], subscribed: true, unsubscribed_at: null, source: "manual", created_at: now };
    case "email_templates": return { tags: [], html: null, design: null, created_at: now, updated_at: now };
    case "wa_contacts": return { tags: [], opted_in: true, opted_out_at: null, opt_out_reason: null, source: "manual", created_at: now };
    case "wa_templates": return { tags: [], examples: [], buttons: [], header_type: "none", header_text: null, header_media_url: null, header_media_name: null, header_example: null, footer: null, status: "approved", rejection_reason: null, provider_name: null, created_at: now };
    // WhatsApp campaigns (Messaging → Campaigns), as migrations 0065 / 0066 set them up.
    case "wa_campaigns": return { audience: { all: true }, variables: {}, status: "draft", total: 0, resend_count: 0, header_value: null, button_values: [], frequency_cap_hours: null, ab_group_id: null, ab_variant: null, scheduled_at: null, started_at: null, sent_at: null, last_error: null, description: null, created_by: null, created_at: now };
    case "wa_campaign_recipients": return { status: "pending", error: null, replied: false, replied_at: null, attempt_count: 0, last_attempt_at: null, sent_at: null, delivered_at: null, read_at: null, provider_message_id: null, created_at: now };
    case "wa_campaign_rounds": return { started_at: now, finished_at: null, triggered_by: null };
    case "wa_campaign_attempts": return { error: null, attempted_at: now, created_at: now };
    case "content_campaigns": return { status: "draft", ready: false, brief: null, created_at: now };
    case "ai_usage_logs": return { credits_used: 0, status: "success", output: null, hidden_at: null, created_at: now };
    default: return { created_at: now };
  }
}

const PREFIX: Record<string, string> = { wifi_outlets: "o", wifi_offers: "of", wifi_reminders: "rm", wifi_segments: "sg", wifi_offer_sends: "s", gr_locations: "l", gr_requests: "rq", gr_feedback: "fb" };
let seq = 0;
/** Studio tables get UUID-shaped ids (some pages check the shape); the captive ones keep short ids. */
const newId = (t: string) =>
  PREFIX[t] ? `${PREFIX[t]}-n${Date.now().toString(36)}${(seq++).toString(36)}` : `00000000-0000-4000-9000-${(Date.now() % 1e8).toString(16).padStart(8, "0")}${(seq++ % 65536).toString(16).padStart(4, "0")}`;
/** Rows in the demo belong to the one demo brand, so brand_id never filters anything out. */
const strip = (r: Row) => {
  const { brand_id: _b, profile_id: _p, ...rest } = r;
  return rest;
};
const OWNER_COLS = new Set(["brand_id", "profile_id"]);

/** Tell the open demo pages their data changed (a no-op outside a server action). */
function touched() {
  try {
    revalidatePath("/zz-captive", "layout");
    revalidatePath("/zz-ai-studio", "layout");
  } catch {
    // rendering a page, not running an action
  }
}

type Filter = (r: Row) => boolean;
type Res = { data: unknown; error: null; count: number | null };
const likeRe = (pattern: string) => new RegExp(`^${pattern.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/%/g, ".*").replace(/_/g, ".")}$`, "i");

class DemoQuery implements PromiseLike<Res> {
  private mode: "select" | "insert" | "update" | "upsert" | "delete" = "select";
  private payload: Row | Row[] | null = null;
  private filters: Filter[] = [];
  private returning = false;
  private counting = false;
  private headOnly = false;
  private conflict: string[] = [];
  private ignoreDup = false;
  private orders: { col: string; asc: boolean }[] = [];
  private max: number | null = null;
  private from = 0;
  constructor(private t: string) {}

  select(_cols?: string, opts?: { count?: string; head?: boolean }) {
    if (this.mode !== "select") this.returning = true;
    if (opts?.count) this.counting = true;
    if (opts?.head) this.headOnly = true;
    return this;
  }
  insert(rows: Row | Row[]) {
    this.mode = "insert";
    this.payload = rows;
    return this;
  }
  update(patch: Row) {
    this.mode = "update";
    this.payload = patch;
    return this;
  }
  upsert(rows: Row | Row[], opts?: { onConflict?: string; ignoreDuplicates?: boolean }) {
    this.mode = "upsert";
    this.payload = rows;
    this.conflict = (opts?.onConflict ?? "").split(",").map((c) => c.trim()).filter((c) => c && !OWNER_COLS.has(c));
    this.ignoreDup = !!opts?.ignoreDuplicates;
    return this;
  }
  delete() {
    this.mode = "delete";
    return this;
  }
  private where(col: string, test: (v: unknown) => boolean) {
    if (!OWNER_COLS.has(col)) this.filters.push((r) => test(r[col]));
    return this;
  }
  eq(col: string, v: unknown) {
    return this.where(col, (x) => x === v || (typeof v === "boolean" && x === undefined && v === false));
  }
  neq(col: string, v: unknown) {
    return this.where(col, (x) => x !== v);
  }
  in(col: string, vs: unknown[]) {
    const set = new Set(vs);
    return this.where(col, (x) => set.has(x));
  }
  gt(col: string, v: unknown) {
    return this.where(col, (x) => x != null && String(x) > String(v));
  }
  gte(col: string, v: unknown) {
    return this.where(col, (x) => x != null && String(x) >= String(v));
  }
  lt(col: string, v: unknown) {
    return this.where(col, (x) => x != null && String(x) < String(v));
  }
  lte(col: string, v: unknown) {
    return this.where(col, (x) => x != null && String(x) <= String(v));
  }
  like(col: string, pattern: string) {
    const re = likeRe(pattern);
    return this.where(col, (x) => re.test(String(x ?? "")));
  }
  ilike(col: string, pattern: string) {
    return this.like(col, pattern);
  }
  is(col: string, v: unknown) {
    return this.where(col, (x) => (x ?? null) === v);
  }
  not(col: string, op: string, v: unknown) {
    if (op === "is") return this.where(col, (x) => (x ?? null) !== v);
    if (op === "like" || op === "ilike") {
      const re = likeRe(String(v));
      return this.where(col, (x) => !re.test(String(x ?? "")));
    }
    if (op === "eq") return this.where(col, (x) => x !== v);
    return this;
  }
  contains(col: string, vs: unknown[]) {
    return this.where(col, (x) => Array.isArray(x) && vs.every((v) => x.includes(v)));
  }
  overlaps(col: string, vs: unknown[]) {
    return this.where(col, (x) => Array.isArray(x) && vs.some((v) => x.includes(v)));
  }
  order(col: string, o?: { ascending?: boolean }) {
    this.orders.push({ col, asc: o?.ascending !== false });
    return this;
  }
  limit(n: number) {
    this.max = n;
    return this;
  }
  range(a: number, b: number) {
    this.from = a;
    this.max = b - a + 1;
    return this;
  }

  private run(): Row[] {
    const tb = table(this.t);
    const match = (r: Row) => this.filters.every((f) => f(r));
    const now = new Date().toISOString();
    if (this.mode === "insert") {
      const list = (Array.isArray(this.payload) ? this.payload : [this.payload!]).map((r) => ({ id: newId(this.t), ...defaults(this.t, now), ...strip(r) }));
      tb.rows.push(...list);
      touched();
      return list;
    }
    if (this.mode === "upsert") {
      if (tb.single) {
        const next = { ...(tb.rows[0] ?? {}), ...strip(this.payload as Row) };
        tb.single(next);
        touched();
        return [next];
      }
      const out: Row[] = [];
      for (const r of Array.isArray(this.payload) ? this.payload : [this.payload!]) {
        const row = strip(r);
        const same = this.conflict.length ? tb.rows.find((x) => this.conflict.every((c) => x[c] === row[c])) : row.id ? tb.rows.find((x) => x.id === row.id) : undefined;
        if (same) {
          if (!this.ignoreDup) out.push(Object.assign(same, row));
        } else {
          const fresh = { id: newId(this.t), ...defaults(this.t, now), ...row };
          tb.rows.push(fresh);
          out.push(fresh);
        }
      }
      touched();
      return out;
    }
    const hit = tb.rows.filter(match);
    if (this.mode === "update") {
      const patch = strip(this.payload as Row);
      for (const r of hit) Object.assign(r, patch);
      if (hit.length) touched();
      return hit;
    }
    if (this.mode === "delete") {
      for (const r of hit) tb.rows.splice(tb.rows.indexOf(r), 1);
      if (hit.length) touched();
      return hit;
    }
    let out = [...hit];
    for (const { col, asc } of [...this.orders].reverse()) {
      out.sort((a, b) => {
        const x = a[col], y = b[col];
        const c = typeof x === "number" && typeof y === "number" ? x - y : String(x ?? "").localeCompare(String(y ?? ""));
        return asc ? c : -c;
      });
    }
    if (this.from || this.max != null) out = out.slice(this.from, this.max != null ? this.from + this.max : undefined);
    return out;
  }

  private result(): Res {
    const rows = this.run();
    if (this.headOnly) return { data: null, error: null, count: rows.length };
    const data = this.mode === "select" || this.returning ? rows : null;
    return { data, error: null, count: this.counting ? rows.length : null };
  }
  single(): Promise<Res> {
    const r = this.result();
    return Promise.resolve({ ...r, data: Array.isArray(r.data) ? (r.data[0] ?? null) : r.data });
  }
  maybeSingle(): Promise<Res> {
    return this.single();
  }
  then<A = Res, B = never>(ok?: ((v: Res) => A | PromiseLike<A>) | null, bad?: ((e: unknown) => B | PromiseLike<B>) | null): PromiseLike<A | B> {
    return Promise.resolve(this.result()).then(ok, bad);
  }
}

/** Database functions the demo pages call. */
function rpc(name: string): PromiseLike<Res> {
  if (name === "sync_captive_contacts") return Promise.resolve({ data: syncCaptiveGuests(), error: null, count: null });
  return Promise.resolve({ data: null, error: null, count: null });
}

/**
 * Captive Portal → customers, as migration 0105 does it: every WiFi guest of the demo
 * café who said yes to offers joins the Email and WhatsApp lists, tagged "Captive Portal".
 */
function syncCaptiveGuests(): number {
  const s = demoStore();
  const emails = table("email_contacts").rows;
  const phones = table("wa_contacts").rows;
  const store = new Map(s.wifi.outlets.map((o) => [o.id, o.name.replace(/^Brew & Co · /, "")]));
  const now = new Date().toISOString();
  let n = 0;
  for (const guest of s.wifi.guests.filter((x) => x.consent_offers)) {
    const tags = ["Captive Portal", ...(guest.last_outlet_id && store.get(guest.last_outlet_id) ? [store.get(guest.last_outlet_id)!] : []), ...(guest.tags ?? [])].slice(0, 20);
    let added = false;
    if (guest.email && !emails.some((e) => e.email === guest.email)) {
      emails.push({ id: newId("email_contacts"), ...defaults("email_contacts", now), name: guest.name, email: guest.email, tags, source: "captive_portal", created_by: null });
      added = true;
    }
    const phone = guest.mobile;
    if (!phones.some((p) => p.phone === phone)) {
      phones.push({ id: newId("wa_contacts"), ...defaults("wa_contacts", now), name: guest.name, phone, tags, source: "captive_portal", created_by: null });
      added = true;
    }
    if (added) n++;
  }
  if (n) touched();
  return n;
}

/** A Supabase-shaped client over the demo store (the demos' pages and actions use it). */
export function demoDb() {
  return { from: (t: string) => new DemoQuery(t), rpc: (name: string) => rpc(name) };
}
