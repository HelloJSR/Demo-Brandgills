// WiFi Marketing upgrades: guest groups, quick offers, store health, router
// setup guides and poster designs. Shared by the brand pages and the server
// actions. No server imports here.

import type { WifiGuest, WifiOutlet } from "@/lib/wifi/types";

const DAY = 86400000;

// --- guest groups ------------------------------------------------------------

export interface WifiSegment {
  id: string;
  name: string;
  min_visits: number;
  away_days: number;
  outlet_id: string | null;
  consent_only: boolean;
  /** A group saved from the Customers filters (migration 0098). */
  filters?: GuestFilter | null;
}

// --- guest filters (Customers page) -------------------------------------------

/** What each guest's visits in the last 90 days say: days seen this week, weekdays or weekends, time of day. */
export interface GuestRhythm {
  /** Days with a visit in the last 7 days (0–7). */
  days7: number;
  /** Last 7 days, today first: was there a visit that day. */
  week: boolean[];
  /** Share of visits on Saturday or Sunday (0–1). */
  weekend: number;
  /** When most visits start: 0 morning (before 12), 1 afternoon (12–17), 2 evening. */
  slot: number;
}

export interface GuestFilter {
  visits?: string;
  last?: string;
  week?: string;
  day?: string;
  time?: string;
  tag?: string;
  offers?: string;
  /** "New group" conditions: a guest matches when every rule of ANY one group matches (OR of ANDs). */
  groups?: GuestRule[][];
}

// --- New group: conditions with OR groups ---------------------------------------

export type RuleField = "visits" | "last" | "first" | "birthday" | "week" | "day" | "time" | "tag" | "outlet" | "offers" | "email";
export interface GuestRule {
  f: RuleField;
  op: string;
  v: string;
}
export const RULE_FIELDS: Record<RuleField, { label: string; ops: [string, string][]; kind: "num" | "pick" | "tag" | "outlet"; unit?: string; vals?: [string, string][] }> = {
  visits: { label: "Number of visits", ops: [["gte", "at least"], ["lte", "at most"], ["eq", "exactly"]], kind: "num" },
  last: { label: "Last visit", ops: [["within", "within the last"], ["over", "more than"]], kind: "num", unit: "days ago" },
  first: { label: "First visit", ops: [["within", "within the last"], ["over", "more than"]], kind: "num", unit: "days ago" },
  birthday: { label: "Birthday", ops: [["next", "in the next"]], kind: "num", unit: "days" },
  week: { label: "Days visited this week", ops: [["gte", "at least"]], kind: "num" },
  day: { label: "Comes on", ops: [["is", "is"]], kind: "pick", vals: [["weekends", "Mostly weekends"], ["weekdays", "Mostly weekdays"]] },
  time: { label: "Comes in the", ops: [["is", "is"]], kind: "pick", vals: [["0", "Morning"], ["1", "Afternoon"], ["2", "Evening"]] },
  tag: { label: "Tag", ops: [["has", "has"], ["not", "doesn't have"]], kind: "tag" },
  outlet: { label: "Store", ops: [["is", "is"], ["not", "is not"]], kind: "outlet" },
  offers: { label: "Allowed offers", ops: [["is", "is"]], kind: "pick", vals: [["yes", "Yes"], ["no", "No"]] },
  email: { label: "Has email", ops: [["is", "is"]], kind: "pick", vals: [["yes", "Yes"], ["no", "No"]] },
};
export const MAX_RULE_GROUPS = 5;
export const MAX_RULES = 8;

/** A new rule for the field, with its first operator and a sensible value. */
export function newRule(f: RuleField, firstTag = "", firstOutlet = ""): GuestRule {
  const F = RULE_FIELDS[f];
  const v = F.vals ? F.vals[0][0] : F.kind === "tag" ? firstTag : F.kind === "outlet" ? firstOutlet : f === "visits" ? "3" : f === "week" ? "2" : f === "birthday" ? "7" : "30";
  return { f, op: F.ops[0][0], v };
}

function cleanGroups(raw: unknown): GuestRule[][] {
  if (!Array.isArray(raw)) return [];
  return raw
    .slice(0, MAX_RULE_GROUPS)
    .map((g) =>
      (Array.isArray(g) ? g : [])
        .slice(0, MAX_RULES)
        .map((r) => (r && typeof r === "object" ? (r as Record<string, unknown>) : {}))
        .filter((r) => typeof r.f === "string" && r.f in RULE_FIELDS && RULE_FIELDS[r.f as RuleField].ops.some(([o]) => o === r.op))
        .map((r) => ({ f: r.f as RuleField, op: String(r.op), v: String(r.v ?? "").trim().slice(0, 60) }))
        .filter((r) => r.v !== ""),
    )
    .filter((g) => g.length);
}

/** Days from today to the next "DD/MM" birthday (0 = today), or -1 when unknown. */
function daysToBirthday(b: string | null, now: number): number {
  if (!b || !/^\d{2}\/\d{2}$/.test(b)) return -1;
  const d = new Date(now);
  const y = d.getUTCFullYear();
  const today = Date.UTC(y, d.getUTCMonth(), d.getUTCDate());
  let next = Date.UTC(y, Number(b.slice(3, 5)) - 1, Number(b.slice(0, 2)));
  if (next < today) next = Date.UTC(y + 1, Number(b.slice(3, 5)) - 1, Number(b.slice(0, 2)));
  return Math.round((next - today) / DAY);
}

export function matchesRule(g: WifiGuest, r: GuestRule, rh: GuestRhythm | undefined, now: number): boolean {
  const n = Number(r.v);
  switch (r.f) {
    case "visits":
      return r.op === "gte" ? g.visits >= n : r.op === "lte" ? g.visits <= n : g.visits === n;
    case "last":
    case "first": {
      const d = daysSince(r.f === "last" ? g.last_seen : g.first_seen, now);
      return r.op === "within" ? d <= n : d > n;
    }
    case "birthday": {
      const d = daysToBirthday(g.birthday, now);
      return d >= 0 && d <= n;
    }
    case "week":
      return (rh?.days7 ?? 0) >= n;
    case "day":
      return !!rh && (r.v === "weekends" ? rh.weekend >= 0.5 : rh.weekend < 0.5);
    case "time":
      return !!rh && rh.slot === n;
    case "tag":
      return (g.tags ?? []).includes(r.v) === (r.op === "has");
    case "outlet":
      return (g.last_outlet_id === r.v || g.first_outlet_id === r.v) === (r.op === "is");
    case "offers":
      return g.consent_offers === (r.v === "yes");
    case "email":
      return !!g.email === (r.v === "yes");
  }
  return true;
}

export const matchesGroups = (g: WifiGuest, groups: GuestRule[][], rh: GuestRhythm | undefined, now: number) => groups.some((grp) => grp.every((r) => matchesRule(g, r, rh, now)));

/** "Last visit more than 30 days ago" — outlets: id → name. */
export function ruleText(r: GuestRule, outlets?: Record<string, string>): string {
  const F = RULE_FIELDS[r.f];
  const op = F.ops.find(([o]) => o === r.op)?.[1] ?? "";
  const v = F.vals?.find(([x]) => x === r.v)?.[1] ?? (F.kind === "outlet" ? (outlets?.[r.v] ?? "a store") : r.v);
  return `${F.label} ${op} ${v}${F.unit ? ` ${F.unit}` : ""}`;
}
export const groupsText = (groups: GuestRule[][], outlets?: Record<string, string>) => groups.map((g) => g.map((r) => ruleText(r, outlets)).join(" and ")).join(" OR ");

export const FILTER_FIELDS: { key: Exclude<keyof GuestFilter, "tag" | "groups">; label: string; options: [string, string][] }[] = [
  { key: "visits", label: "Visits", options: [["1", "1 visit"], ["2+", "2 or more visits"], ["5+", "5 or more visits"], ["10+", "10 or more visits"]] },
  { key: "last", label: "Last visit", options: [["7", "This week"], ["30", "This month"], ["31+", "Not in 30 days"], ["61+", "Not in 60 days"]] },
  { key: "week", label: "Last 7 days", options: [["1+", "Came this week"], ["3+", "3+ days this week"], ["5+", "5+ days (daily)"]] },
  { key: "day", label: "Comes on", options: [["weekdays", "Mostly weekdays"], ["weekends", "Mostly weekends"]] },
  { key: "time", label: "Time", options: [["0", "Mostly mornings"], ["1", "Mostly afternoons"], ["2", "Mostly evenings"]] },
  { key: "offers", label: "Offers", options: [["yes", "Allowed offers"], ["no", "Didn't allow offers"]] },
];
const FILTER_KEYS: (keyof GuestFilter)[] = ["visits", "last", "week", "day", "time", "tag", "offers"];

/** Only known keys and values: what is saved with a group. */
export function cleanFilter(raw: unknown): GuestFilter {
  const f = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const out: GuestFilter = {};
  for (const field of FILTER_FIELDS) {
    const v = String(f[field.key] ?? "");
    if (field.options.some(([o]) => o === v)) out[field.key] = v;
  }
  const tag = String(f.tag ?? "").trim().slice(0, 30);
  if (tag) out.tag = tag;
  const groups = cleanGroups(f.groups);
  if (groups.length) out.groups = groups;
  return out;
}
export const filterIsEmpty = (f: GuestFilter) => !FILTER_KEYS.some((k) => f[k]) && !f.groups?.length;

export function matchesFilter(g: WifiGuest, f: GuestFilter, r: GuestRhythm | undefined, now: number): boolean {
  if (f.visits && !(f.visits === "1" ? g.visits === 1 : g.visits >= parseInt(f.visits))) return false;
  if (f.last) {
    const d = daysSince(g.last_seen, now);
    if (f.last.endsWith("+") ? d < parseInt(f.last) : d >= parseInt(f.last)) return false;
  }
  if (f.week && (r?.days7 ?? 0) < parseInt(f.week)) return false;
  if (f.day && (!r || (f.day === "weekends" ? r.weekend < 0.5 : r.weekend >= 0.5))) return false;
  if (f.time && (!r || r.slot !== Number(f.time))) return false;
  if (f.tag && !(f.tag === "__none" ? !(g.tags ?? []).length : (g.tags ?? []).includes(f.tag))) return false;
  if (f.offers && (f.offers === "yes") !== g.consent_offers) return false;
  if (f.groups?.length && !matchesGroups(g, f.groups, r, now)) return false;
  return true;
}

/** "5 or more visits · Mostly weekends · Tagged Regular". */
export function filterText(f: GuestFilter): string {
  const parts = FILTER_FIELDS.filter((x) => f[x.key]).map((x) => x.options.find(([v]) => v === f[x.key])?.[1] ?? "");
  if (f.tag) parts.push(f.tag === "__none" ? "No tag" : `Tagged ${f.tag}`);
  if (f.groups?.length) parts.push(groupsText(f.groups));
  return parts.filter(Boolean).join(" · ");
}

export type SegmentIcon = "users" | "star" | "warning" | "calendar" | "trendUp" | "filter";
export interface SegmentDef {
  id: string;
  name: string;
  desc: string;
  color: string;
  icon: SegmentIcon;
  custom?: boolean;
  test: (g: WifiGuest) => boolean;
}

export const daysSince = (iso: string, now: number) => Math.floor((now - new Date(iso).getTime()) / DAY);
/** Month number (1–12) of a "DD/MM" birthday. */
export const birthdayMonth = (b: string | null) => (b && /^\d{2}\/\d{2}$/.test(b) ? Number(b.slice(3, 5)) : 0);

export const VIP_VISITS = 5;
export const AT_RISK_DAYS = 30;

/** The ready-made groups, then the brand's own. `month` is this month (1–12) in the brand's time zone. */
export function segmentDefs(custom: WifiSegment[], now: number, month: number, rhythm: Record<string, GuestRhythm> = {}): SegmentDef[] {
  const base: SegmentDef[] = [
    { id: "all", name: "All guests", desc: "Everyone on your WiFi", color: "#8c8b9c", icon: "users", test: () => true },
    { id: "vip", name: "VIP", desc: `${VIP_VISITS} or more visits`, color: "#d9a856", icon: "star", test: (g) => g.visits >= VIP_VISITS },
    { id: "risk", name: "At risk", desc: `Came 2+ times, not seen in ${AT_RISK_DAYS} days`, color: "#e2685c", icon: "warning", test: (g) => g.visits > 1 && daysSince(g.last_seen, now) >= AT_RISK_DAYS },
    { id: "bday", name: "Birthday this month", desc: "Good time for the birthday offer", color: "#c084fc", icon: "calendar", test: (g) => birthdayMonth(g.birthday) === month },
    { id: "new", name: "New this week", desc: "First visit in the last 7 days", color: "#34c98b", icon: "trendUp", test: (g) => daysSince(g.first_seen, now) <= 7 },
  ];
  return [
    ...base,
    ...custom.map<SegmentDef>((s) => ({
      id: s.id,
      name: s.name,
      desc: s.filters && !filterIsEmpty(s.filters) ? filterText(s.filters) : segmentRuleText(s),
      color: "#60a5fa",
      icon: "filter",
      custom: true,
      test: (g) =>
        (!s.filters || matchesFilter(g, s.filters, rhythm[g.id], now)) &&
        g.visits >= s.min_visits &&
        (!s.away_days || daysSince(g.last_seen, now) >= s.away_days) &&
        (!s.outlet_id || g.last_outlet_id === s.outlet_id || g.first_outlet_id === s.outlet_id) &&
        (!s.consent_only || g.consent_offers),
    })),
  ];
}

export function segmentRuleText(s: Pick<WifiSegment, "min_visits" | "away_days">): string {
  return `${s.min_visits}+ visit${s.min_visits === 1 ? "" : "s"}${s.away_days ? `, away ${s.away_days}+ days` : ""}`;
}

export const GUEST_TAGS = ["Regular", "Staff", "Family", "Influencer", "Corporate"];

// --- offers ------------------------------------------------------------------

export interface QuickOffer {
  key: string;
  name: string;
  message: string;
  icon: "calendar" | "star" | "heart" | "target";
}

/** Ready-made offers, plus the brand's own (Dashboard → Offers). {name} becomes the guest's first name. */
export function quickOffers(brand: string, own: { id: string; name: string; message: string }[]): QuickOffer[] {
  const ready: QuickOffer[] = [
    { key: "miss", name: "We miss you", message: `Hi {name}, we haven't seen you in a while! Here's 15% off your next visit to ${brand}.`, icon: "heart" },
    { key: "bday", name: "Birthday treat", message: `Happy birthday {name}! Your next treat is on us at ${brand} this week.`, icon: "calendar" },
    { key: "vip", name: "VIP thank you", message: `Thank you for being a regular, {name}. Enjoy a little extra on us at your next visit to ${brand}.`, icon: "star" },
  ];
  // A brand offer with the same name as a ready-made one gets a tag, so the list never shows the name twice.
  const taken = new Set(ready.map((o) => o.name.trim().toLowerCase()));
  return [
    ...ready,
    ...own.map<QuickOffer>((o) => ({ key: o.id, name: taken.has(o.name.trim().toLowerCase()) ? `${o.name} (your offer)` : o.name, message: o.message, icon: "target" })),
  ];
}

export const firstName = (name: string | null) => (name ?? "").trim().split(/\s+/)[0] || "there";
export const fillMessage = (msg: string, guestName: string | null) => msg.replaceAll("{name}", firstName(guestName));

export interface WifiSend {
  id: string;
  guest_id: string | null;
  offer_key: string;
  offer_name: string;
  code: string;
  status: "queued" | "sent" | "failed" | "used";
  created_at: string;
}

// --- store health ------------------------------------------------------------

export type OutletState = "ok" | "warn" | "new" | "paused";
export interface OutletHealth {
  last_at: string | null;
  total: number;
  today: number;
  week: number;
  prevWeek: number;
}
/** Hours without a login after which a busy store gets a "check the router" warning. */
export const QUIET_HOURS = 24;

export function outletState(o: Pick<WifiOutlet, "active" | "setup_steps">, h: OutletHealth | undefined, now: number): OutletState {
  if (!o.active) return "paused";
  if (!h || !h.last_at) return "new";
  const hours = (now - new Date(h.last_at).getTime()) / 3600000;
  // Only warn for stores that normally get guests: some logins in the last two weeks.
  return hours >= QUIET_HOURS && h.week + h.prevWeek > 0 ? "warn" : "ok";
}

export function agoText(iso: string | null, now: number): string {
  if (!iso) return "Never";
  const m = Math.max(0, Math.round((now - new Date(iso).getTime()) / 60000));
  if (m < 1) return "Just now";
  if (m < 60) return `${m} minute${m === 1 ? "" : "s"} ago`;
  const h = Math.round(m / 60);
  if (h < 48) return `${h} hour${h === 1 ? "" : "s"} ago`;
  const d = Math.round(h / 24);
  return `${d} days ago`;
}

// --- router setup guides -----------------------------------------------------

export interface RouterStep {
  title: string;
  text: string;
  copy?: "portal" | "garden";
  /** A small drawing of the router screen: menu, active item, breadcrumb, what to click or fill. */
  mock: { menu: string[]; active: string; crumb: string; kind: "btn" | "field"; label: string; value?: string };
}
export interface RouterGuide {
  level: string;
  sub: string;
  steps: RouterStep[];
}

const OMADA_MENU = ["Wired Networks", "Wireless Networks", "Authentication", "Services", "Site"];
const MIKROTIK_MENU = ["Interfaces", "Wireless", "IP", "System", "Files"];
const UNIFI_MENU = ["WiFi", "Networks", "Hotspot", "Security", "System"];
const MERAKI_MENU = ["Network-wide", "Wireless", "Splash page", "Access control", "Firewall"];
const OTHER_MENU = ["Status", "Wireless", "Guest", "Security", "Admin"];

export const ROUTER_GUIDES: Record<string, RouterGuide> = {
  "TP-Link Omada": {
    level: "Easiest",
    sub: "Omada Controller / Cloud",
    steps: [
      { title: "Open your Omada Controller", text: "Sign in at omada.tplinkcloud.com or your local controller, then pick this store's site.", mock: { menu: ["Dashboard", "Sites", "Devices", "Clients", "Settings"], active: "Sites", crumb: "Omada Cloud › Sites › {store}", kind: "btn", label: "Launch" } },
      { title: "Turn on the portal", text: 'Go to Settings → Authentication → Portal → Create New Portal. Choose "External Portal Server".', mock: { menu: OMADA_MENU, active: "Authentication", crumb: "Settings › Authentication › Portal", kind: "field", label: "Authentication Type", value: "External Portal Server" } },
      { title: "Paste the BrandGills link", text: 'Put this link in "External Portal URL" and select the WiFi name.', copy: "portal", mock: { menu: OMADA_MENU, active: "Authentication", crumb: "Portal › Create New Portal", kind: "field", label: "External Portal URL", value: "{link}" } },
      { title: "Allow BrandGills before login", text: 'Under "Access Control" → Pre-Authentication Access, add these addresses so the page opens before guests are online.', copy: "garden", mock: { menu: OMADA_MENU, active: "Authentication", crumb: "Portal › Access Control", kind: "field", label: "Pre-Authentication Access", value: "{garden}" } },
    ],
  },
  MikroTik: {
    level: "Medium",
    sub: "RouterOS hotspot",
    steps: [
      { title: "Open WinBox or WebFig", text: "Connect to the store router as admin.", mock: { menu: MIKROTIK_MENU, active: "System", crumb: "WinBox › Connect", kind: "field", label: "Connect To", value: "192.168.88.1  ·  admin" } },
      { title: "Set up the hotspot", text: "IP → Hotspot → Hotspot Setup on the WiFi interface. Accept the defaults.", mock: { menu: MIKROTIK_MENU, active: "IP", crumb: "IP › Hotspot › Hotspot Setup", kind: "field", label: "HotSpot Interface", value: "wlan1" } },
      { title: "Use the BrandGills login page", text: "Files → hotspot → edit login.html so it sends guests to this link.", copy: "portal", mock: { menu: MIKROTIK_MENU, active: "Files", crumb: "Files › hotspot › login.html", kind: "field", label: "Sends guests to", value: "{link}" } },
      { title: "Allow BrandGills before login", text: "IP → Hotspot → Walled Garden → add these addresses.", copy: "garden", mock: { menu: MIKROTIK_MENU, active: "IP", crumb: "IP › Hotspot › Walled Garden", kind: "field", label: "Dst. Host", value: "{garden}" } },
    ],
  },
  UniFi: {
    level: "Easy",
    sub: "UniFi Network app",
    steps: [
      { title: "Open the UniFi Network app", text: "Pick the site for this store.", mock: { menu: ["Dashboard", "Devices", "Clients", "Insights", "Settings"], active: "Dashboard", crumb: "UniFi Network › Sites › {store}", kind: "btn", label: "Open site" } },
      { title: "Turn on the Hotspot portal", text: 'Settings → Hotspot → Enable, and choose "External portal server".', mock: { menu: UNIFI_MENU, active: "Hotspot", crumb: "Settings › Hotspot", kind: "field", label: "Portal", value: "External portal server" } },
      { title: "Paste the BrandGills link", text: "Use this link as the portal address.", copy: "portal", mock: { menu: UNIFI_MENU, active: "Hotspot", crumb: "Hotspot › External portal", kind: "field", label: "Portal address", value: "{link}" } },
      { title: "Allow BrandGills before login", text: 'Add these addresses under "Pre-authorization access".', copy: "garden", mock: { menu: UNIFI_MENU, active: "Hotspot", crumb: "Hotspot › Pre-authorization access", kind: "field", label: "Allowed hosts", value: "{garden}" } },
    ],
  },
  "Cisco Meraki": {
    level: "Easy",
    sub: "Meraki Dashboard",
    steps: [
      { title: "Open the Meraki Dashboard", text: "Sign in at dashboard.meraki.com and pick this store's network.", mock: { menu: MERAKI_MENU, active: "Network-wide", crumb: "Meraki › Networks › {store}", kind: "btn", label: "Open network" } },
      { title: "Turn on the splash page", text: 'Wireless → Access control → choose the guest WiFi name → Splash page: "Click-through".', mock: { menu: MERAKI_MENU, active: "Access control", crumb: "Wireless › Access control", kind: "field", label: "Splash page", value: "Click-through" } },
      { title: "Paste the BrandGills link", text: 'Wireless → Splash page → "Use custom URL" and paste this link.', copy: "portal", mock: { menu: MERAKI_MENU, active: "Splash page", crumb: "Wireless › Splash page", kind: "field", label: "Custom splash URL", value: "{link}" } },
      { title: "Allow BrandGills before login", text: 'Access control → "Walled garden ranges" → add these addresses.', copy: "garden", mock: { menu: MERAKI_MENU, active: "Access control", crumb: "Access control › Walled garden", kind: "field", label: "Walled garden ranges", value: "{garden}" } },
    ],
  },
  Other: {
    level: "Ask us",
    sub: "Any router with a captive portal",
    steps: [
      { title: "Find the captive portal setting", text: "It may be called Hotspot, Guest portal or Splash page.", mock: { menu: OTHER_MENU, active: "Guest", crumb: "Router › Guest / Hotspot", kind: "btn", label: "Captive portal" } },
      { title: 'Choose "external" portal', text: "Pick the option that sends guests to a web page.", mock: { menu: OTHER_MENU, active: "Guest", crumb: "Guest › Portal type", kind: "field", label: "Portal type", value: "External" } },
      { title: "Paste the BrandGills link", text: "Use this link as the page address.", copy: "portal", mock: { menu: OTHER_MENU, active: "Guest", crumb: "Guest › Portal page", kind: "field", label: "Page address", value: "{link}" } },
      { title: "Allow BrandGills before login", text: "Add these addresses to the allowed list (walled garden).", copy: "garden", mock: { menu: OTHER_MENU, active: "Security", crumb: "Security › Allowed sites", kind: "field", label: "Walled garden", value: "{garden}" } },
    ],
  },
};
export const SETUP_STEPS = 4;
export const routerGuide = (router: string) => ROUTER_GUIDES[router] ?? ROUTER_GUIDES.Other;

// --- poster designer ---------------------------------------------------------

export type PosterSize = "a4" | "a5" | "tent" | "sticker";
export type PosterTpl = "dark" | "light" | "gold";
export interface PosterDesign {
  size: PosterSize;
  tpl: PosterTpl;
  head: string;
  arabic: boolean;
  logo: boolean;
  ssid: boolean;
  steps: boolean;
}
export const POSTER_SIZES: Record<PosterSize, { label: string; sub: string; w: number; h: number }> = {
  a4: { label: "A4", sub: "Wall poster", w: 600, h: 848 },
  a5: { label: "A5", sub: "Counter / door", w: 540, h: 764 },
  tent: { label: "Table tent", sub: "Folds on tables", w: 680, h: 480 },
  sticker: { label: "Sticker", sub: "10 × 10 cm", w: 520, h: 520 },
};
export const POSTER_TPLS: Record<PosterTpl, { label: string; swatch: string }> = {
  dark: { label: "Classic dark", swatch: "#111111" },
  light: { label: "Clean light", swatch: "#fbfaf7" },
  gold: { label: "Gold frame", swatch: "radial-gradient(120% 80% at 50% 0%, #2a2418, #0d0d0f 70%)" },
};
export const DEFAULT_POSTER: PosterDesign = { size: "a5", tpl: "dark", head: "Free WiFi", arabic: false, logo: true, ssid: true, steps: true };

export function cleanPoster(raw: unknown): PosterDesign | null {
  if (!raw || typeof raw !== "object") return null;
  const p = raw as Partial<PosterDesign>;
  return {
    size: p.size && p.size in POSTER_SIZES ? p.size : DEFAULT_POSTER.size,
    tpl: p.tpl && p.tpl in POSTER_TPLS ? p.tpl : DEFAULT_POSTER.tpl,
    head: String(p.head ?? DEFAULT_POSTER.head).trim().slice(0, 28) || DEFAULT_POSTER.head,
    arabic: !!p.arabic,
    logo: p.logo !== false,
    ssid: p.ssid !== false,
    steps: p.steps !== false,
  };
}

const xesc = (s: string) => s.replace(/[&<>"']/g, (m) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[m]!);

/**
 * The poster as one SVG: the same drawing is shown in the designer, saved as a
 * PNG and printed. `qr` is the QR code as a PNG data URL.
 */
export function posterSvg(d: PosterDesign, o: { brand: string; ssid: string; code: string; qr: string | null }): string {
  const { w, h } = POSTER_SIZES[d.size];
  const dark = d.tpl !== "light";
  const fg = dark ? "#ffffff" : "#18181b";
  const sub = dark ? "rgba(255,255,255,0.72)" : "#52525b";
  const font = "Arial, Helvetica, sans-serif";
  const parts: string[] = [];
  const bg =
    d.tpl === "light"
      ? `<rect width="${w}" height="${h}" rx="28" fill="#fbfaf7"/>`
      : d.tpl === "dark"
        ? `<rect width="${w}" height="${h}" rx="28" fill="#111111"/>`
        : `<defs><radialGradient id="pg" cx="50%" cy="0%" r="110%"><stop offset="0" stop-color="#2a2418"/><stop offset="0.7" stop-color="#0d0d0f"/></radialGradient></defs><rect width="${w}" height="${h}" rx="28" fill="url(#pg)"/><rect x="22" y="22" width="${w - 44}" height="${h - 44}" rx="20" fill="none" stroke="rgba(217,168,86,0.6)" stroke-width="3"/>`;
  parts.push(bg);
  const gold = `<defs><linearGradient id="gt" x1="0" x2="1"><stop offset="0" stop-color="#efcd8c"/><stop offset="0.5" stop-color="#d9a856"/><stop offset="1" stop-color="#b8893a"/></linearGradient></defs>`;
  parts.push(gold);
  const headFill = d.tpl === "gold" ? "url(#gt)" : d.tpl === "dark" ? "#d9a856" : "#18181b";
  const initials = d.logo ? xesc((o.brand || "BG").split(/\s+/).filter(Boolean).map((x) => x[0]).join("").slice(0, 2).toUpperCase()) : "";
  const logo = (cx: number, y: number, s: number) =>
    d.logo
      ? `<rect x="${cx - s / 2}" y="${y}" width="${s}" height="${s}" rx="${s * 0.26}" fill="${d.tpl === "light" ? "#18181b" : d.tpl === "gold" ? "#d9a856" : "#26262a"}" stroke="${d.tpl === "dark" ? "rgba(217,168,86,0.35)" : "none"}"/><text x="${cx}" y="${y + s * 0.64}" text-anchor="middle" font-family="${font}" font-weight="700" font-size="${s * 0.4}" fill="${d.tpl === "gold" ? "#1c1608" : "#ffffff"}">${initials}</text>`
      : "";
  const qrBox = (x: number, y: number, s: number) =>
    `<rect x="${x}" y="${y}" width="${s}" height="${s}" rx="20" fill="#ffffff" stroke="${d.tpl === "light" ? "#e7e2d8" : "none"}"/>${o.qr ? `<image href="${o.qr}" x="${x + 16}" y="${y + 16}" width="${s - 32}" height="${s - 32}"/>` : ""}`;
  const pill = (cx: number, y: number, text: string) => {
    const pw = text.length * 15 + 36;
    return `<rect x="${cx - pw / 2}" y="${y}" width="${pw}" height="40" rx="20" fill="none" stroke="${dark ? "rgba(217,168,86,0.55)" : "#d4d4d8"}" stroke-width="2"/><text x="${cx}" y="${y + 27}" text-anchor="middle" font-family="Consolas, monospace" font-size="20" letter-spacing="3" fill="${dark ? "#d9a856" : "#3f3f46"}">${xesc(text)}</text>`;
  };
  const steps3 = (cx: number, y: number) => {
    const items = ["Scan", "Join", "Enjoy"];
    const gap = 128;
    return items
      .map((t, i) => {
        const x = cx + (i - 1) * gap;
        return `<circle cx="${x - 30}" cy="${y}" r="14" fill="${dark ? "#d9a856" : "#18181b"}"/><text x="${x - 30}" y="${y + 6}" text-anchor="middle" font-family="${font}" font-weight="700" font-size="16" fill="${dark ? "#1c1608" : "#ffffff"}">${i + 1}</text><text x="${x - 10}" y="${y + 7}" font-family="${font}" font-size="19" font-weight="600" fill="${fg}">${t}</text>`;
      })
      .join("");
  };

  if (d.size === "tent") {
    const lx = (w - 236 - 56) / 2 + 8;
    let y = 70;
    if (d.logo) {
      parts.push(logo(lx, y, 64));
      y += 96;
    } else y += 30;
    parts.push(`<text x="${lx}" y="${y + 10}" text-anchor="middle" font-family="${font}" font-weight="700" font-size="44" fill="${headFill}">${xesc(d.head)}</text>`);
    y += 50;
    if (d.arabic) {
      parts.push(`<text x="${lx}" y="${y + 6}" text-anchor="middle" direction="rtl" font-family="Tahoma, Arial, sans-serif" font-weight="700" font-size="30" fill="${fg}">واي فاي مجاني</text>`);
      y += 46;
    }
    parts.push(`<text x="${lx}" y="${y + 8}" text-anchor="middle" font-family="${font}" font-size="20" fill="${sub}">Scan with your phone camera</text>`);
    parts.push(pill(lx, y + 34, o.code));
    const s = 236, qx = w - s - 56, qy = (h - s) / 2 - (d.ssid ? 18 : 0);
    parts.push(qrBox(qx, qy, s));
    if (d.ssid) parts.push(`<text x="${qx + s / 2}" y="${qy + s + 38}" text-anchor="middle" font-family="${font}" font-size="19" fill="${sub}">WiFi: ${xesc(o.ssid)}</text>`);
  } else {
    const cx = w / 2;
    const big = d.size === "a4" ? 1 : d.size === "a5" ? 0.92 : 0.85;
    const sticker = d.size === "sticker";
    let y = sticker ? 46 : 56;
    if (d.logo && !sticker) {
      parts.push(logo(cx, y, 70 * big));
      y += 70 * big + 46;
    } else y += 40;
    parts.push(`<text x="${cx}" y="${y}" text-anchor="middle" font-family="${font}" font-weight="700" font-size="${(sticker ? 46 : 60) * big}" fill="${headFill}">${xesc(d.head)}</text>`);
    y += 24;
    if (d.arabic) {
      y += 30;
      parts.push(`<text x="${cx}" y="${y}" text-anchor="middle" direction="rtl" font-family="Tahoma, Arial, sans-serif" font-weight="700" font-size="${(sticker ? 30 : 38) * big}" fill="${fg}">واي فاي مجاني</text>`);
      y += 10;
    }
    if (!sticker) {
      y += 34;
      parts.push(`<text x="${cx}" y="${y}" text-anchor="middle" font-family="${font}" font-size="${22 * big}" fill="${sub}">Scan with your phone camera</text>`);
    }
    y += 26;
    const footer = (sticker ? 0 : (d.ssid ? 40 : 0) + (d.steps ? 50 : 0)) + 64;
    const s = Math.min(w - 160, h - y - footer - 20);
    parts.push(qrBox(cx - s / 2, y, s));
    y += s + 36;
    if (d.ssid && !sticker) {
      parts.push(`<text x="${cx}" y="${y}" text-anchor="middle" font-family="${font}" font-size="${21 * big}" fill="${sub}">WiFi: ${xesc(o.ssid)}</text>`);
      y += 44;
    }
    if (d.steps && !sticker) {
      parts.push(steps3(cx, y));
      y += 40;
    }
    parts.push(pill(cx, Math.min(y, h - 62), o.code));
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${parts.join("")}</svg>`;
}

/** Addresses the router must allow before login, so the BrandGills page can open. */
export function walledGarden(appUrl: string, supabaseUrl: string | undefined): string {
  const host = (u: string | undefined) => {
    try {
      return u ? new URL(u).host : "";
    } catch {
      return "";
    }
  };
  return Array.from(new Set([host(appUrl), host(supabaseUrl), "*.supabase.co"].filter(Boolean))).join(", ");
}
