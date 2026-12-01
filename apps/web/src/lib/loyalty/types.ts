// Loyalty, Coupons & Wallet card: shapes and helpers shared by the brand pages
// and the server actions. No server imports here.

export const LOYALTY_BASE = "/brand/loyalty";

export type ProgramMode = "points" | "stamps" | "both";
export interface Tier {
  name: string;
  min: number;
  mult: number;
}
export interface CardDesign {
  title: string;
  color: string;
  accent: string;
  show: "points" | "tier" | "next";
  strip: "gold" | "glow" | "plain";
}
export interface LoyaltyProgram {
  active: boolean;
  mode: ProgramMode;
  per_aed: number;
  visit_bonus: number;
  signup_bonus: number;
  birthday_bonus: number;
  expiry_months: number;
  tiers: Tier[];
  stamps_need: number;
  stamps_reward: string;
  stamp_rule: "visit" | "bill";
  stamp_min_bill: number;
  card: CardDesign;
}
export const DEFAULT_TIERS: Tier[] = [
  { name: "Silver", min: 0, mult: 1 },
  { name: "Gold", min: 500, mult: 1.25 },
  { name: "Platinum", min: 1500, mult: 1.5 },
];
export const DEFAULT_CARD: CardDesign = { title: "Rewards card", color: "#111111", accent: "#d9a856", show: "points", strip: "gold" };
export const DEFAULT_PROGRAM: LoyaltyProgram = {
  active: true,
  mode: "both",
  per_aed: 1,
  visit_bonus: 10,
  signup_bonus: 25,
  birthday_bonus: 50,
  expiry_months: 12,
  tiers: DEFAULT_TIERS,
  stamps_need: 10,
  stamps_reward: "Free coffee",
  stamp_rule: "visit",
  stamp_min_bill: 15,
  card: DEFAULT_CARD,
};
export const CARD_COLORS: [string, string][] = [
  ["#111111", "#d9a856"],
  ["#1c1a17", "#efcd8c"],
  ["#f6f3ec", "#8f6a1a"],
  ["#0f2a2a", "#7dd3c0"],
  ["#2b1220", "#f0a6c8"],
  ["#13213c", "#9cc3ff"],
];

/** Whatever is stored, back to a safe program. */
export function cleanProgram(raw: Partial<LoyaltyProgram> | null | undefined): LoyaltyProgram {
  const r = raw ?? {};
  const num = (v: unknown, d: number, min = 0, max = 1e6) => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : d;
  };
  const tiersIn = Array.isArray(r.tiers) && r.tiers.length === 3 ? r.tiers : DEFAULT_TIERS;
  const tiers = tiersIn.map((t, i) => ({
    name: DEFAULT_TIERS[i].name,
    min: i === 0 ? 0 : Math.round(num(t?.min, DEFAULT_TIERS[i].min, 1, 1e6)),
    mult: Math.round(num(t?.mult, DEFAULT_TIERS[i].mult, 1, 5) * 100) / 100,
  }));
  if (tiers[2].min <= tiers[1].min) tiers[2].min = tiers[1].min + 1;
  const c = (r.card ?? {}) as Partial<CardDesign>;
  const hex = (v: unknown, d: string) => (typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v) ? v : d);
  return {
    active: r.active !== false,
    mode: r.mode === "points" || r.mode === "stamps" ? r.mode : "both",
    per_aed: Math.round(num(r.per_aed, 1, 0, 100) * 100) / 100,
    visit_bonus: Math.round(num(r.visit_bonus, 10, 0, 10000)),
    signup_bonus: Math.round(num(r.signup_bonus, 25, 0, 10000)),
    birthday_bonus: Math.round(num(r.birthday_bonus, 50, 0, 10000)),
    expiry_months: Math.round(num(r.expiry_months, 12, 0, 60)),
    tiers,
    stamps_need: Math.round(num(r.stamps_need, 10, 3, 20)),
    stamps_reward: String(r.stamps_reward ?? "Free coffee").trim().slice(0, 60) || "Free coffee",
    stamp_rule: r.stamp_rule === "bill" ? "bill" : "visit",
    stamp_min_bill: num(r.stamp_min_bill, 15, 1, 100000),
    card: {
      title: String(c.title ?? DEFAULT_CARD.title).trim().slice(0, 28) || DEFAULT_CARD.title,
      color: hex(c.color, DEFAULT_CARD.color),
      accent: hex(c.accent, DEFAULT_CARD.accent),
      show: c.show === "tier" || c.show === "next" ? c.show : "points",
      strip: c.strip === "glow" || c.strip === "plain" ? c.strip : "gold",
    },
  };
}

export const tierOf = (program: Pick<LoyaltyProgram, "tiers">, lifetime: number): Tier =>
  [...program.tiers].reverse().find((t) => lifetime >= t.min) ?? program.tiers[0];
export const nextTier = (program: Pick<LoyaltyProgram, "tiers">, lifetime: number): Tier | null => program.tiers.find((t) => t.min > lifetime) ?? null;
export const stampsOn = (p: Pick<LoyaltyProgram, "mode">) => p.mode !== "points";
export const pointsOn = (p: Pick<LoyaltyProgram, "mode">) => p.mode !== "stamps";

/** Points for one bill: AED × rate × level speed, plus the visit bonus. */
export function pointsFor(program: LoyaltyProgram, lifetime: number, bill: number): number {
  const t = tierOf(program, lifetime);
  return Math.round(Math.floor(bill * program.per_aed) * t.mult) + program.visit_bonus;
}

export interface Reward {
  id: string;
  name: string;
  points: number;
  icon: string;
  cost: number;
  active: boolean;
}
export const REWARD_ICONS = ["cup", "gift", "percent", "star"] as const;

export interface Member {
  id: string;
  mobile: string;
  name: string | null;
  birthday: string | null;
  points: number;
  lifetime_points: number;
  stamps: number;
  visits: number;
  spend: number;
  rewards_taken: number;
  wallet: "apple" | "google" | null;
  home_outlet_id: string | null;
  joined_at: string;
  last_visit_at: string | null;
  comeback_sent_at: string | null;
}
export interface LedgerRow {
  id: string;
  kind: string;
  points: number;
  stamps: number;
  bill: number | null;
  note: string | null;
  outlet_id: string | null;
  staff_name: string | null;
  created_at: string;
}

export type CouponType = "percent" | "amount" | "product" | "visit";
export interface Coupon {
  id: string;
  name: string;
  type: CouponType;
  value: number;
  product: string | null;
  product_cost: number;
  min_spend: number;
  starts_on: string;
  ends_on: string;
  per_customer: number;
  total_limit: number;
  outlet_ids: string[];
  mode: "unique" | "shared";
  shared_code: string | null;
  target: string;
  status: "on" | "paused";
  created_at: string;
}
export const COUPON_TYPES: { value: CouponType; label: string; sub: string; icon: string }[] = [
  { value: "percent", label: "% off", sub: "e.g. 15% off the bill", icon: "percent" },
  { value: "amount", label: "Amount off", sub: "e.g. AED 20 off", icon: "coin" },
  { value: "product", label: "Free item", sub: "e.g. a free croissant", icon: "gift" },
  { value: "visit", label: "Visit reward", sub: "e.g. every 5th visit", icon: "refresh" },
];
export const COUPON_TARGETS: { value: string; label: string; sub: string }[] = [
  { value: "everyone", label: "Everyone", sub: "All members" },
  { value: "new", label: "New members", sub: "Joined in the last 30 days" },
  { value: "top", label: "Gold & Platinum", sub: "Top levels" },
  { value: "birthday", label: "Birthday this month", sub: "From the WiFi form" },
  { value: "away", label: "Not seen in 30 days", sub: "Bring them back" },
];
/** A coupon for the guests the brand tagged on WiFi Marketing → Customers: "tag:<name>". */
export const TAG_TARGET = "tag:";
export const targetLabel = (v: string) => (v.startsWith(TAG_TARGET) ? `Tagged "${v.slice(TAG_TARGET.length)}"` : COUPON_TARGETS.find((t) => t.value === v)?.label ?? v);

/** `tagsByMobile`: the WiFi guests' tags by mobile number, for "tag:" targets. */
export function inTarget(target: string, m: Member, program: LoyaltyProgram, now = Date.now(), tagsByMobile?: Map<string, string[]>): boolean {
  const day = 86400000;
  if (target.startsWith(TAG_TARGET)) return !!tagsByMobile?.get(m.mobile)?.includes(target.slice(TAG_TARGET.length));
  if (target === "new") return now - new Date(m.joined_at).getTime() <= 30 * day;
  if (target === "top") return tierOf(program, m.lifetime_points).name !== program.tiers[0].name;
  if (target === "birthday") return !!m.birthday && Number(m.birthday.slice(3, 5)) === new Date(now).getMonth() + 1;
  if (target === "away") return !!m.last_visit_at && now - new Date(m.last_visit_at).getTime() > 30 * day;
  return true;
}

export function couponValue(c: Pick<Coupon, "type" | "value" | "product">): [string, string] {
  if (c.type === "percent") return [`${trim(c.value)}%`, "off"];
  if (c.type === "amount") return [trim(c.value), "AED off"];
  if (c.type === "product") return ["Free", c.product || "item"];
  return [ordinal(c.value), "visit free"];
}
export function couponDesc(c: Pick<Coupon, "type" | "value" | "product">): string {
  if (c.type === "percent") return `${trim(c.value)}% off the bill`;
  if (c.type === "amount") return `AED ${trim(c.value)} off the bill`;
  if (c.type === "product") return `A free ${c.product || "item"}`;
  return `Every ${ordinal(c.value)} visit: free ${c.product || "item"}`;
}
/** The discount on one bill. A free item counts as what it costs the brand. */
export function discountOf(c: Pick<Coupon, "type" | "value" | "product_cost">, bill: number): number {
  if (c.type === "percent") return Math.round(bill * c.value) / 100;
  if (c.type === "amount") return Math.min(c.value, bill);
  return c.product_cost || 0;
}
export const needsBill = (c: Pick<Coupon, "type">) => c.type === "percent" || c.type === "amount";

export type CouponState = { tone: "ok" | "warn" | "bad" | "n"; label: string };
export function couponState(c: Pick<Coupon, "status" | "starts_on" | "ends_on">, today: string): CouponState {
  if (c.status === "paused") return { tone: "n", label: "Paused" };
  if (c.ends_on < today) return { tone: "bad", label: "Expired" };
  if (c.starts_on > today) return { tone: "warn", label: "Starts later" };
  return { tone: "ok", label: "Live" };
}

const CODE_ALPHABET = "ABCDEFGHJKMNPQRTUVWXYZ2346789";
export function codePrefix(name: string): string {
  return (name.toUpperCase().replace(/[^A-Z]/g, "").slice(0, 4) || "CODE").padEnd(2, "X");
}
export function randomCode(prefix: string): string {
  let s = "";
  for (let i = 0; i < 4; i++) s += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
  return `${prefix}-${s}`;
}

export const trim = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/0+$/, "").replace(/\.$/, ""));
export function ordinal(n: number): string {
  const s = ["th", "st", "nd", "rd"], v = Math.round(n) % 100;
  return Math.round(n) + (s[(v - 20) % 10] || s[v] || s[0]);
}
export const aed = (n: number) => `AED ${Number(n || 0).toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
export const initials = (name: string | null, fallback = "M") =>
  (name ?? "").trim().split(/\s+/).filter(Boolean).map((w) => w[0]).join("").slice(0, 2).toUpperCase() || fallback;
export const maskMobile = (m: string) => (m.length > 6 ? `+${m.slice(0, Math.max(2, m.length - 9))} ••• ${m.slice(-4)}` : `+${m}`);

/** Members who used to come often but are now much later than their usual gap. */
export function leaving(members: Member[], now = Date.now()): (Member & { gap: number; away: number })[] {
  const day = 86400000;
  return members
    .filter((m) => m.last_visit_at && m.visits >= 3)
    .map((m) => {
      const away = (now - new Date(m.last_visit_at!).getTime()) / day;
      const gap = Math.max(3, (new Date(m.last_visit_at!).getTime() - new Date(m.joined_at).getTime()) / day / Math.max(1, m.visits - 1));
      return { ...m, gap, away };
    })
    .filter((m) => m.away >= 14 && m.away >= 2.5 * m.gap)
    .sort((a, b) => b.away - a.away);
}
