"use server";

import { randomBytes, scryptSync, timingSafeEqual } from "crypto";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { currentWorkspaceRole } from "@/lib/workspace";
import { DIAL_CODES } from "@/lib/currency";
import { timeZoneForCountry } from "@/lib/timezone";
import {
  COUPON_TARGETS,
  LOYALTY_BASE,
  REWARD_ICONS,
  cleanProgram,
  codePrefix,
  couponState,
  discountOf,
  inTarget,
  TAG_TARGET,
  needsBill,
  pointsFor,
  randomCode,
  stampsOn,
  type CardDesign,
  type Coupon,
  type CouponType,
  type LedgerRow,
  type LoyaltyProgram,
  type Member,
} from "@/lib/loyalty/types";
import { setupPending } from "@/lib/setup-pending";

// Loyalty, Coupons & Wallet card: everything the brand and its counter staff change.

export type LResult<T = unknown> = ({ ok: true; message?: string } & T) | { ok: false; error: string };

const MEMBER_COLS = "id, mobile, name, birthday, points, lifetime_points, stamps, visits, spend, rewards_taken, wallet, home_outlet_id, joined_at, last_visit_at, comeback_sent_at";
const COUPON_COLS = "id, name, type, value, product, product_cost, min_spend, starts_on, ends_on, per_customer, total_limit, outlet_ids, mode, shared_code, target, status, created_at";
/** How long the counter can undo something. */
const UNDO_MS = 2 * 60 * 1000;

async function ctx() {
  const profile = await getCurrentProfile();
  if (profile.account_type !== "brand" && profile.account_type !== "agency") return { error: "Loyalty is for brand accounts." as const };
  if ((await currentWorkspaceRole()) === "viewer") return { error: "Your role can view Loyalty but not change it. Ask a workspace admin for editor access." as const };
  return { profile, supabase: await createClient() };
}
type Ctx = Exclude<Awaited<ReturnType<typeof ctx>>, { error: string }>;
const refresh = () => revalidatePath(LOYALTY_BASE, "layout");
const str = (v: unknown, max: number) => String(v ?? "").trim().slice(0, max);
const missing = (e: { code?: string; message?: string } | null) => !!e && (e.code === "42P01" || e.code === "PGRST205" || /does not exist|schema cache/i.test(e.message ?? ""));
const dbErr = (e: { code?: string; message?: string } | null, fallback: string) => (missing(e) ? setupPending("Loyalty needs migration 0088_loyalty.sql. Run it in Supabase, then try again.") : fallback);
const today = (c: Ctx) => new Intl.DateTimeFormat("en-CA", { timeZone: timeZoneForCountry(c.profile.country) ?? "Asia/Dubai", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
const num = (m: Record<string, unknown>) => ({ ...m, spend: Number(m.spend) }) as unknown as Member;

async function programOf(c: Ctx): Promise<LoyaltyProgram> {
  const { data } = await c.supabase.from("loyalty_programs").select("*").eq("brand_id", c.profile.id).maybeSingle();
  return cleanProgram((data ?? {}) as Partial<LoyaltyProgram>);
}
async function memberOf(c: Ctx, id: string): Promise<Member | null> {
  const { data } = await c.supabase.from("loyalty_members").select(MEMBER_COLS).eq("brand_id", c.profile.id).eq("id", id).maybeSingle();
  return data ? num(data) : null;
}
async function couponOf(c: Ctx, id: string): Promise<Coupon | null> {
  const { data } = await c.supabase.from("loyalty_coupons").select(COUPON_COLS).eq("brand_id", c.profile.id).eq("id", id).maybeSingle();
  return data ? ({ ...data, value: Number(data.value), product_cost: Number(data.product_cost), min_spend: Number(data.min_spend), outlet_ids: data.outlet_ids ?? [] } as Coupon) : null;
}
/** The brand's WiFi guests' tags by mobile number, for coupons given to a tag. */
async function guestTags(c: Ctx): Promise<Map<string, string[]>> {
  const out = new Map<string, string[]>();
  for (let from = 0; from < 50000; from += 1000) {
    const { data, error } = await c.supabase.from("wifi_guests").select("mobile, tags").eq("brand_id", c.profile.id).range(from, from + 999);
    if (error || !data) break;
    for (const r of data as { mobile: string; tags: string[] | null }[]) if (r.tags?.length) out.set(r.mobile, r.tags);
    if (data.length < 1000) break;
  }
  return out;
}

async function allMembers(c: Ctx): Promise<Member[]> {
  const out: Member[] = [];
  for (let from = 0; from < 50000; from += 1000) {
    const { data } = await c.supabase.from("loyalty_members").select(MEMBER_COLS).eq("brand_id", c.profile.id).range(from, from + 999);
    out.push(...(data ?? []).map(num));
    if (!data || data.length < 1000) break;
  }
  return out;
}
/** Digits with the country code: "050 123 4567" in the UAE → "971501234567". */
function fullMobile(raw: string, country: string | null): string | null {
  let d = raw.replace(/\D/g, "");
  const dial = (DIAL_CODES[country ?? ""] ?? "").replace(/\D/g, "");
  if (raw.trim().startsWith("+") || raw.trim().startsWith("00")) d = d.replace(/^00/, "");
  else if (dial && !d.startsWith(dial)) d = dial + d.replace(/^0+/, "");
  return /^[1-9][0-9]{7,14}$/.test(d) ? d : null;
}

// ---------------------------------------------------------------------------
// Program, rewards, card design
// ---------------------------------------------------------------------------

export async function saveProgram(input: LoyaltyProgram): Promise<LResult> {
  const c = await ctx();
  if ("error" in c) return { ok: false, error: c.error! };
  const p = cleanProgram(input);
  if (p.tiers[2].min <= p.tiers[1].min) return { ok: false, error: "Platinum must start higher than Gold." };
  const { error } = await c.supabase.from("loyalty_programs").upsert({ brand_id: c.profile.id, ...p, updated_at: new Date().toISOString() }, { onConflict: "brand_id" });
  if (error) return { ok: false, error: dbErr(error, "Couldn't save the program.") };
  refresh();
  return { ok: true, message: "Loyalty program saved" };
}

export async function saveCardDesign(card: CardDesign): Promise<LResult> {
  const c = await ctx();
  if ("error" in c) return { ok: false, error: c.error! };
  const p = await programOf(c);
  const next = cleanProgram({ ...p, card });
  const { error } = await c.supabase.from("loyalty_programs").upsert({ brand_id: c.profile.id, ...next, updated_at: new Date().toISOString() }, { onConflict: "brand_id" });
  if (error) return { ok: false, error: dbErr(error, "Couldn't save the card.") };
  refresh();
  return { ok: true, message: "Card design saved" };
}

export async function saveReward(input: { id?: string; name: string; points: number; icon: string; cost: number }): Promise<LResult> {
  const c = await ctx();
  if ("error" in c) return { ok: false, error: c.error! };
  const name = str(input.name, 60), points = Math.round(Number(input.points)), cost = Math.max(0, Number(input.cost) || 0);
  if (!name) return { ok: false, error: "Name the reward." };
  if (!(points > 0)) return { ok: false, error: "Points must be more than 0." };
  const icon = (REWARD_ICONS as readonly string[]).includes(input.icon) ? input.icon : "gift";
  const row = { name, points, icon, cost };
  const { error } = input.id
    ? await c.supabase.from("loyalty_rewards").update(row).eq("id", input.id).eq("brand_id", c.profile.id)
    : await c.supabase.from("loyalty_rewards").insert({ brand_id: c.profile.id, ...row });
  if (error) return { ok: false, error: dbErr(error, "Couldn't save the reward.") };
  refresh();
  return { ok: true, message: input.id ? "Reward saved" : `${name} added` };
}

export async function deleteReward(id: string): Promise<LResult> {
  const c = await ctx();
  if ("error" in c) return { ok: false, error: c.error! };
  const { error } = await c.supabase.from("loyalty_rewards").delete().eq("id", id).eq("brand_id", c.profile.id);
  if (error) return { ok: false, error: dbErr(error, "Couldn't remove the reward.") };
  refresh();
  return { ok: true, message: "Reward removed" };
}

/** Saved as a record now; the message reaches phones once Apple / Google Wallet are connected. */
export async function sendCardUpdate(input: { title: string; body: string; audience: string }): Promise<LResult> {
  const c = await ctx();
  if ("error" in c) return { ok: false, error: c.error! };
  const title = str(input.title, 60), body = str(input.body, 200);
  if (!title || !body) return { ok: false, error: "Write a title and a message." };
  const [p, members, { data: rewards }] = await Promise.all([programOf(c), allMembers(c), c.supabase.from("loyalty_rewards").select("points").eq("brand_id", c.profile.id).eq("active", true)]);
  const near = (m: Member) => (rewards ?? []).some((r) => r.points > m.points && r.points - m.points <= 40);
  const who = members.filter((m) => m.wallet && (input.audience === "all" || (input.audience === "near" ? near(m) : pointsTier(p, m) === input.audience)));
  const audience = input.audience === "all" ? "All card holders" : input.audience === "near" ? "Close to a reward" : `${input.audience} members`;
  const { error } = await c.supabase.from("loyalty_card_updates").insert({ brand_id: c.profile.id, title, body, audience, recipients: who.length });
  if (error) return { ok: false, error: dbErr(error, "Couldn't save the update.") };
  refresh();
  return { ok: true, message: `Update saved for ${who.length} card holder${who.length === 1 ? "" : "s"}` };
}
function pointsTier(p: LoyaltyProgram, m: Member) {
  return [...p.tiers].reverse().find((t) => m.lifetime_points >= t.min)?.name ?? p.tiers[0].name;
}

// ---------------------------------------------------------------------------
// Coupons
// ---------------------------------------------------------------------------

export interface CouponInput {
  name: string;
  type: CouponType;
  value: number;
  product: string;
  product_cost: number;
  min_spend: number;
  starts_on: string;
  ends_on: string;
  per_customer: number;
  total_limit: number;
  outlet_ids: string[];
  mode: "unique" | "shared";
  shared_code: string;
  target: string;
}

async function giveCodes(c: Ctx, coupon: { id: string; name: string }, members: Member[]): Promise<number> {
  const prefix = codePrefix(coupon.name);
  let given = 0;
  for (let i = 0; i < members.length; i += 500) {
    const chunk = members.slice(i, i + 500);
    for (let tries = 0; tries < 4; tries++) {
      const rows = chunk.map((m) => ({ brand_id: c.profile.id, coupon_id: coupon.id, member_id: m.id, code: randomCode(prefix) }));
      const { error } = await c.supabase.from("loyalty_coupon_codes").insert(rows);
      if (!error) {
        given += rows.length;
        break;
      }
      if (error.code !== "23505") throw new Error(error.message);
    }
  }
  return given;
}

export async function createCoupon(input: CouponInput): Promise<LResult<{ id: string }>> {
  const c = await ctx();
  if ("error" in c) return { ok: false, error: c.error! };
  const name = str(input.name, 60);
  const type: CouponType = ["percent", "amount", "product", "visit"].includes(input.type) ? input.type : "percent";
  const value = Number(input.value) || 0;
  const product = str(input.product, 60);
  if (!name) return { ok: false, error: "Give the coupon a name." };
  if (type === "percent" && (value < 1 || value > 100)) return { ok: false, error: "The discount must be between 1 and 100%." };
  if (type === "amount" && value < 1) return { ok: false, error: "Enter the discount amount." };
  if ((type === "product" || type === "visit") && !product) return { ok: false, error: "Write the free item." };
  if (type === "visit" && value < 2) return { ok: false, error: "Pick the 2nd visit or later." };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.starts_on) || !/^\d{4}-\d{2}-\d{2}$/.test(input.ends_on)) return { ok: false, error: "Pick both dates." };
  if (input.ends_on < input.starts_on) return { ok: false, error: "The end date must be after the start date." };
  const per = Math.max(1, Math.round(Number(input.per_customer) || 1)), total = Math.max(1, Math.round(Number(input.total_limit) || 1));
  if (per > total) return { ok: false, error: "Uses per guest can't be more than the total." };
  const mode = input.mode === "shared" ? "shared" : "unique";
  const shared = mode === "shared" ? str(input.shared_code, 14).toUpperCase().replace(/[^A-Z0-9]/g, "") : null;
  if (mode === "shared" && (!shared || shared.length < 4)) return { ok: false, error: "The code needs at least 4 letters or numbers." };
  // A ready-made group, or the WiFi guests tagged with one of the brand's tags ("tag:Regular").
  const tagName = String(input.target ?? "").startsWith(TAG_TARGET) ? str(String(input.target).slice(TAG_TARGET.length), 30) : "";
  const target = tagName ? TAG_TARGET + tagName : COUPON_TARGETS.some((t) => t.value === input.target) ? input.target : "everyone";
  const { data: stores } = await c.supabase.from("wifi_outlets").select("id").eq("brand_id", c.profile.id);
  const storeIds = new Set((stores ?? []).map((s) => s.id));
  const outlets = (input.outlet_ids ?? []).filter((id) => storeIds.has(id));
  const row = {
    brand_id: c.profile.id,
    name,
    type,
    value: type === "product" ? 0 : value,
    product: type === "product" || type === "visit" ? product : null,
    product_cost: Math.max(0, Number(input.product_cost) || 0),
    min_spend: Math.max(0, Number(input.min_spend) || 0),
    starts_on: input.starts_on,
    ends_on: input.ends_on,
    per_customer: per,
    total_limit: total,
    outlet_ids: outlets.length === storeIds.size ? [] : outlets,
    mode,
    shared_code: shared,
    target: mode === "shared" ? "everyone" : target,
  };
  const { data, error } = await c.supabase.from("loyalty_coupons").insert(row).select("id").single();
  if (error) return { ok: false, error: error.code === "23505" ? "Another coupon already uses this code." : dbErr(error, "Couldn't create the coupon.") };
  let given = 0;
  if (mode === "unique") {
    const [p, members, tagsByMobile] = await Promise.all([programOf(c), allMembers(c), tagName ? guestTags(c) : Promise.resolve(undefined)]);
    try {
      given = await giveCodes(c, { id: data.id, name }, members.filter((m) => inTarget(target, m, p, Date.now(), tagsByMobile)));
    } catch {
      return { ok: false, error: "The coupon was made but its codes couldn't be created. Open it and use \"Give to more members\"." };
    }
  }
  refresh();
  return { ok: true, id: data.id, message: mode === "unique" ? `"${name}" created · ${given} codes given` : `"${name}" created · code ${shared}` };
}

export async function setCouponStatus(id: string, status: "on" | "paused"): Promise<LResult> {
  const c = await ctx();
  if ("error" in c) return { ok: false, error: c.error! };
  const { error } = await c.supabase.from("loyalty_coupons").update({ status }).eq("id", id).eq("brand_id", c.profile.id);
  if (error) return { ok: false, error: dbErr(error, "Couldn't change the coupon.") };
  refresh();
  return { ok: true, message: status === "paused" ? "Coupon paused: its codes stop working" : "Coupon is on" };
}

export async function deleteCoupon(id: string): Promise<LResult> {
  const c = await ctx();
  if ("error" in c) return { ok: false, error: c.error! };
  const { error } = await c.supabase.from("loyalty_coupons").delete().eq("id", id).eq("brand_id", c.profile.id);
  if (error) return { ok: false, error: dbErr(error, "Couldn't delete the coupon.") };
  refresh();
  return { ok: true, message: "Coupon deleted" };
}

export async function giveCodesToMore(id: string): Promise<LResult> {
  const c = await ctx();
  if ("error" in c) return { ok: false, error: c.error! };
  const coupon = await couponOf(c, id);
  if (!coupon || coupon.mode !== "unique") return { ok: false, error: "This coupon doesn't use own codes." };
  const [members, { data: have }] = await Promise.all([allMembers(c), c.supabase.from("loyalty_coupon_codes").select("member_id").eq("coupon_id", id).limit(50000)]);
  const got = new Set((have ?? []).map((h) => h.member_id));
  // Only members in the coupon's group (a tag coupon stays with the guests carrying that tag).
  const target = coupon.target || "everyone";
  const [p, tagsByMobile] = await Promise.all([programOf(c), target.startsWith(TAG_TARGET) ? guestTags(c) : Promise.resolve(undefined)]);
  const add = members.filter((m) => !got.has(m.id) && inTarget(target, m, p, Date.now(), tagsByMobile));
  if (!add.length) return { ok: true, message: "Everyone in this coupon's group already has a code" };
  try {
    const n = await giveCodes(c, coupon, add);
    refresh();
    return { ok: true, message: `${n} new codes given` };
  } catch {
    return { ok: false, error: "Couldn't make the codes. Please try again." };
  }
}

export async function couponCodes(id: string): Promise<{ code: string; member: string | null; used: boolean }[]> {
  const c = await ctx();
  if ("error" in c) return [];
  const [{ data: codes }, { data: used }] = await Promise.all([
    c.supabase.from("loyalty_coupon_codes").select("id, code, member:loyalty_members(name, mobile)").eq("brand_id", c.profile.id).eq("coupon_id", id).order("created_at").limit(5000),
    c.supabase.from("loyalty_redemptions").select("code_id").eq("brand_id", c.profile.id).eq("coupon_id", id).not("code_id", "is", null).limit(5000),
  ]);
  const usedSet = new Set((used ?? []).map((u) => u.code_id));
  return ((codes ?? []) as unknown as { id: string; code: string; member: { name: string | null; mobile: string } | { name: string | null; mobile: string }[] | null }[]).map((r) => {
    const m = Array.isArray(r.member) ? r.member[0] : r.member;
    return { code: r.code, member: m ? m.name || `+${m.mobile}` : null, used: usedSet.has(r.id) };
  });
}

// ---------------------------------------------------------------------------
// Members
// ---------------------------------------------------------------------------

export async function memberLedger(memberId: string): Promise<LedgerRow[]> {
  const c = await ctx();
  if ("error" in c) return [];
  const { data } = await c.supabase.from("loyalty_ledger").select("id, kind, points, stamps, bill, note, outlet_id, staff_name, created_at").eq("brand_id", c.profile.id).eq("member_id", memberId).order("created_at", { ascending: false }).limit(30);
  return (data ?? []) as LedgerRow[];
}

export async function memberCodes(memberId: string): Promise<{ code: string; coupon: string; state: string }[]> {
  const c = await ctx();
  if ("error" in c) return [];
  const [{ data }, { data: used }] = await Promise.all([
    c.supabase.from("loyalty_coupon_codes").select("id, code, coupon:loyalty_coupons(name, status, starts_on, ends_on)").eq("brand_id", c.profile.id).eq("member_id", memberId).limit(50),
    c.supabase.from("loyalty_redemptions").select("code_id").eq("brand_id", c.profile.id).eq("member_id", memberId).not("code_id", "is", null).limit(200),
  ]);
  const usedSet = new Set((used ?? []).map((u) => u.code_id));
  const t = today(c);
  return ((data ?? []) as unknown as { id: string; code: string; coupon: Coupon | Coupon[] | null }[]).map((r) => {
    const cp = Array.isArray(r.coupon) ? r.coupon[0] : r.coupon;
    return { code: r.code, coupon: cp?.name ?? "Coupon", state: usedSet.has(r.id) ? "Used" : cp ? couponState(cp, t).label : "—" };
  });
}

export async function adjustPoints(memberId: string, delta: number, reason: string): Promise<LResult> {
  const c = await ctx();
  if ("error" in c) return { ok: false, error: c.error! };
  const n = Math.round(Number(delta));
  const why = str(reason, 120);
  if (!n) return { ok: false, error: "Enter how many points." };
  if (!why) return { ok: false, error: "Write a reason so the team knows why." };
  const m = await memberOf(c, memberId);
  if (!m) return { ok: false, error: "Member not found." };
  if (n < 0 && -n > m.points) return { ok: false, error: `They only have ${m.points} points.` };
  const { error } = await c.supabase.from("loyalty_members").update({ points: m.points + n, lifetime_points: m.lifetime_points + Math.max(0, n) }).eq("id", m.id);
  if (error) return { ok: false, error: dbErr(error, "Couldn't change the points.") };
  await c.supabase.from("loyalty_ledger").insert({ brand_id: c.profile.id, member_id: m.id, kind: "adjust", points: n, note: why });
  refresh();
  return { ok: true, message: `${n > 0 ? "Added" : "Removed"} ${Math.abs(n)} points` };
}

/** Gives each member a "We miss you" code (made once, reused after). Sending by WhatsApp comes later. */
export async function sendComeback(memberIds: string[]): Promise<LResult> {
  const c = await ctx();
  if ("error" in c) return { ok: false, error: c.error! };
  const ids = Array.from(new Set(memberIds)).slice(0, 2000);
  if (!ids.length) return { ok: false, error: "Nobody picked." };
  let { data: coupon } = await c.supabase.from("loyalty_coupons").select("id, name").eq("brand_id", c.profile.id).eq("name", "We miss you 20% off").maybeSingle();
  if (!coupon) {
    const end = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
    const ins = await c.supabase.from("loyalty_coupons").insert({ brand_id: c.profile.id, name: "We miss you 20% off", type: "percent", value: 20, starts_on: today(c), ends_on: end, per_customer: 1, total_limit: 5000, mode: "unique", target: "away" }).select("id, name").single();
    if (ins.error) return { ok: false, error: dbErr(ins.error, "Couldn't make the comeback coupon.") };
    coupon = ins.data;
  }
  const { data: have } = await c.supabase.from("loyalty_coupon_codes").select("member_id").eq("coupon_id", coupon.id).in("member_id", ids);
  const got = new Set((have ?? []).map((h) => h.member_id));
  const members = (await allMembers(c)).filter((m) => ids.includes(m.id) && !got.has(m.id));
  try {
    await giveCodes(c, coupon, members);
  } catch {
    return { ok: false, error: "Couldn't make the codes. Please try again." };
  }
  await c.supabase.from("loyalty_members").update({ comeback_sent_at: new Date().toISOString() }).eq("brand_id", c.profile.id).in("id", ids);
  refresh();
  return { ok: true, message: `Comeback code given to ${ids.length} member${ids.length === 1 ? "" : "s"}` };
}

/** WiFi guests become members (each once), with the joining bonus. */
export async function importWifiGuests(): Promise<LResult> {
  const c = await ctx();
  if ("error" in c) return { ok: false, error: c.error! };
  const p = await programOf(c);
  const { data: guests, error } = await c.supabase.from("wifi_guests").select("mobile, name, birthday, visits, first_seen, last_seen, last_outlet_id").eq("brand_id", c.profile.id).limit(20000);
  if (error) return { ok: false, error: missing(error) ? setupPending("WiFi Marketing isn't set up yet (migration 0087).") : "Couldn't read the WiFi guests." };
  if (!guests?.length) return { ok: true, message: "No WiFi guests to add yet" };
  let added = 0;
  for (let i = 0; i < guests.length; i += 500) {
    const rows = guests.slice(i, i + 500).map((g) => ({
      brand_id: c.profile.id,
      mobile: g.mobile,
      name: g.name,
      birthday: g.birthday,
      visits: g.visits,
      points: p.signup_bonus,
      lifetime_points: p.signup_bonus,
      joined_at: g.first_seen,
      last_visit_at: g.last_seen,
      home_outlet_id: g.last_outlet_id,
    }));
    const { data: ins, error: e2 } = await c.supabase.from("loyalty_members").upsert(rows, { onConflict: "brand_id,mobile", ignoreDuplicates: true }).select("id");
    if (e2) return { ok: false, error: dbErr(e2, "Couldn't add the guests.") };
    if (ins?.length && p.signup_bonus) await c.supabase.from("loyalty_ledger").insert(ins.map((m) => ({ brand_id: c.profile.id, member_id: m.id, kind: "signup", points: p.signup_bonus, note: "Joined from the WiFi" })));
    added += ins?.length ?? 0;
  }
  refresh();
  return { ok: true, message: added ? `${added} WiFi guest${added === 1 ? "" : "s"} added as members` : "Every WiFi guest is already a member" };
}

// ---------------------------------------------------------------------------
// Counter staff (PIN)
// ---------------------------------------------------------------------------

const hashPin = (pin: string, salt = randomBytes(16).toString("hex")) => `${salt}:${scryptSync(pin, salt, 32).toString("hex")}`;
function pinMatches(pin: string, stored: string) {
  const [salt, hash] = stored.split(":");
  if (!salt || !hash) return false;
  const a = Buffer.from(scryptSync(pin, salt, 32).toString("hex")), b = Buffer.from(hash);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function saveStaff(name: string, pin: string): Promise<LResult> {
  const c = await ctx();
  if ("error" in c) return { ok: false, error: c.error! };
  const n = str(name, 40);
  if (!n) return { ok: false, error: "Write the staff member's name." };
  if (!/^\d{4}$/.test(pin)) return { ok: false, error: "The PIN must be 4 numbers." };
  const { data: all } = await c.supabase.from("loyalty_staff").select("pin_hash").eq("brand_id", c.profile.id).eq("active", true);
  if ((all ?? []).some((s) => pinMatches(pin, s.pin_hash))) return { ok: false, error: "Another staff member already uses this PIN." };
  const { error } = await c.supabase.from("loyalty_staff").insert({ brand_id: c.profile.id, name: n, pin_hash: hashPin(pin) });
  if (error) return { ok: false, error: dbErr(error, "Couldn't add the staff member.") };
  refresh();
  return { ok: true, message: `${n} can now use staff mode` };
}

export async function deleteStaff(id: string): Promise<LResult> {
  const c = await ctx();
  if ("error" in c) return { ok: false, error: c.error! };
  const { error } = await c.supabase.from("loyalty_staff").delete().eq("id", id).eq("brand_id", c.profile.id);
  if (error) return { ok: false, error: dbErr(error, "Couldn't remove the staff member.") };
  refresh();
  return { ok: true, message: "Staff member removed" };
}

export async function verifyPin(pin: string): Promise<LResult<{ name: string }>> {
  const c = await ctx();
  if ("error" in c) return { ok: false, error: c.error! };
  if (!/^\d{4}$/.test(pin)) return { ok: false, error: "Wrong PIN" };
  const { data } = await c.supabase.from("loyalty_staff").select("name, pin_hash").eq("brand_id", c.profile.id).eq("active", true);
  const s = (data ?? []).find((x) => pinMatches(pin, x.pin_hash));
  return s ? { ok: true, name: s.name } : { ok: false, error: "Wrong PIN" };
}

// ---------------------------------------------------------------------------
// Counter: check a code or mobile, redeem, add points, stamps, rewards, undo
// ---------------------------------------------------------------------------

export type CheckResult =
  | { kind: "bad"; title: string; why: string }
  | { kind: "coupon"; coupon: Coupon; codeId: string | null; code: string; member: Member | null }
  | { kind: "member"; member: Member }
  | { kind: "new"; mobile: string };

export async function checkAtCounter(raw: string, outletId: string | null): Promise<CheckResult> {
  const c = await ctx();
  if ("error" in c) return { kind: "bad", title: "Not allowed", why: c.error! };
  const v = raw.trim().toUpperCase().replace(/\s/g, "");
  if (!v) return { kind: "bad", title: "Type a code", why: "Scan or type a coupon code, or the member's mobile." };
  if (/^\+?\d{7,15}$/.test(v)) {
    const mobile = fullMobile(v, c.profile.country);
    if (!mobile) return { kind: "bad", title: "Check the number", why: "That mobile number doesn't look right." };
    const { data } = await c.supabase.from("loyalty_members").select(MEMBER_COLS).eq("brand_id", c.profile.id).eq("mobile", mobile).maybeSingle();
    return data ? { kind: "member", member: num(data) } : { kind: "new", mobile };
  }
  let coupon: Coupon | null = null, codeId: string | null = null, member: Member | null = null;
  const { data: code } = await c.supabase.from("loyalty_coupon_codes").select("id, coupon_id, member_id").eq("brand_id", c.profile.id).eq("code", v).maybeSingle();
  if (code) {
    coupon = await couponOf(c, code.coupon_id);
    codeId = code.id;
    if (code.member_id) member = await memberOf(c, code.member_id);
  } else {
    const { data: sh } = await c.supabase.from("loyalty_coupons").select("id").eq("brand_id", c.profile.id).eq("shared_code", v).maybeSingle();
    if (sh) coupon = await couponOf(c, sh.id);
  }
  if (!coupon) return { kind: "bad", title: "Code not found", why: "Check the letters and try again." };
  const bad = await couponProblem(c, coupon, codeId, outletId);
  if (bad) return { kind: "bad", ...bad };
  return { kind: "coupon", coupon, codeId, code: v, member };
}

async function couponProblem(c: Ctx, coupon: Coupon, codeId: string | null, outletId: string | null): Promise<{ title: string; why: string } | null> {
  const t = today(c);
  if (coupon.status === "paused") return { title: "Coupon paused", why: `"${coupon.name}" was paused by the brand.` };
  if (coupon.ends_on < t) return { title: "Expired", why: `"${coupon.name}" ended on ${new Date(coupon.ends_on).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}.` };
  if (coupon.starts_on > t) return { title: "Not started yet", why: `"${coupon.name}" starts on ${new Date(coupon.starts_on).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}.` };
  if (codeId) {
    const { data: used } = await c.supabase.from("loyalty_redemptions").select("created_at, staff_name, outlet:wifi_outlets(name)").eq("code_id", codeId).maybeSingle();
    if (used) {
      const o = used.outlet as unknown as { name: string } | { name: string }[] | null;
      const at = Array.isArray(o) ? o[0]?.name : o?.name;
      return { title: "Already used", why: `Used on ${new Date(used.created_at).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}${at ? ` at ${at}` : ""}${used.staff_name ? ` by ${used.staff_name}` : ""}. Each code works once.` };
    }
  }
  if (coupon.outlet_ids.length && outletId && !coupon.outlet_ids.includes(outletId)) return { title: "Not for this store", why: `"${coupon.name}" works at other stores only.` };
  const { count } = await c.supabase.from("loyalty_redemptions").select("id", { count: "exact", head: true }).eq("coupon_id", coupon.id);
  if ((count ?? 0) >= coupon.total_limit) return { title: "Limit reached", why: `All ${coupon.total_limit} uses of "${coupon.name}" are gone.` };
  return null;
}

export async function redeemCoupon(input: { couponId: string; codeId: string | null; outletId: string | null; bill: number; staff: string | null }): Promise<LResult<{ id: string; discount: number }>> {
  const c = await ctx();
  if ("error" in c) return { ok: false, error: c.error! };
  const coupon = await couponOf(c, input.couponId);
  if (!coupon) return { ok: false, error: "Coupon not found." };
  const bad = await couponProblem(c, coupon, input.codeId, input.outletId);
  if (bad) return { ok: false, error: `${bad.title}: ${bad.why}` };
  const bill = Math.max(0, Number(input.bill) || 0);
  if (needsBill(coupon) && bill < coupon.min_spend) return { ok: false, error: `The bill must be at least AED ${coupon.min_spend} for this coupon.` };
  let memberId: string | null = null;
  if (input.codeId) {
    const { data } = await c.supabase.from("loyalty_coupon_codes").select("member_id").eq("id", input.codeId).maybeSingle();
    memberId = data?.member_id ?? null;
  }
  const discount = discountOf(coupon, bill);
  const { data, error } = await c.supabase
    .from("loyalty_redemptions")
    .insert({ brand_id: c.profile.id, coupon_id: coupon.id, code_id: input.codeId, member_id: memberId, outlet_id: input.outletId, bill, discount, staff_name: str(input.staff, 40) || null })
    .select("id")
    .single();
  if (error) return { ok: false, error: error.code === "23505" ? "Already used: this code was just redeemed." : dbErr(error, "Couldn't redeem the coupon.") };
  refresh();
  return { ok: true, id: data.id, discount, message: "Coupon redeemed" };
}

export async function undoRedemption(id: string): Promise<LResult> {
  const c = await ctx();
  if ("error" in c) return { ok: false, error: c.error! };
  const { data } = await c.supabase.from("loyalty_redemptions").select("created_at").eq("id", id).eq("brand_id", c.profile.id).maybeSingle();
  if (!data) return { ok: false, error: "Nothing to undo." };
  if (Date.now() - new Date(data.created_at).getTime() > UNDO_MS) return { ok: false, error: "Too late to undo (2 minutes)." };
  const { error } = await c.supabase.from("loyalty_redemptions").delete().eq("id", id);
  if (error) return { ok: false, error: "Couldn't undo." };
  refresh();
  return { ok: true, message: "Undone: the code works again" };
}

export async function joinMember(mobileRaw: string, name: string, outletId: string | null): Promise<LResult<{ member: Member }>> {
  const c = await ctx();
  if ("error" in c) return { ok: false, error: c.error! };
  const mobile = fullMobile(mobileRaw, c.profile.country);
  if (!mobile) return { ok: false, error: "That mobile number doesn't look right." };
  const p = await programOf(c);
  const { data, error } = await c.supabase
    .from("loyalty_members")
    .insert({ brand_id: c.profile.id, mobile, name: str(name, 80) || null, points: p.signup_bonus, lifetime_points: p.signup_bonus, home_outlet_id: outletId })
    .select(MEMBER_COLS)
    .single();
  if (error) return { ok: false, error: error.code === "23505" ? "This number is already a member." : dbErr(error, "Couldn't add the member.") };
  if (p.signup_bonus) await c.supabase.from("loyalty_ledger").insert({ brand_id: c.profile.id, member_id: data.id, kind: "signup", points: p.signup_bonus, note: "Joined at the counter", outlet_id: outletId });
  refresh();
  return { ok: true, member: num(data), message: `Welcome! ${p.signup_bonus ? `${p.signup_bonus} joining points added` : "Member added"}` };
}

type CounterOut = LResult<{ member: Member; ledgerIds: string[]; note: string }>;

async function applyChange(c: Ctx, m: Member, change: Partial<Member>, rows: Omit<LedgerRow, "id" | "created_at">[]): Promise<CounterOut> {
  const { data, error } = await c.supabase.from("loyalty_members").update(change).eq("id", m.id).eq("brand_id", c.profile.id).select(MEMBER_COLS).single();
  if (error) return { ok: false, error: dbErr(error, "Couldn't save. Please try again.") };
  const { data: led } = await c.supabase.from("loyalty_ledger").insert(rows.map((r) => ({ brand_id: c.profile.id, member_id: m.id, ...r }))).select("id");
  refresh();
  return { ok: true, member: num(data), ledgerIds: (led ?? []).map((l) => l.id), note: "" };
}

export async function addPurchase(memberId: string, billIn: number, outletId: string | null, staff: string | null): Promise<CounterOut> {
  const c = await ctx();
  if ("error" in c) return { ok: false, error: c.error! };
  const bill = Math.round((Number(billIn) || 0) * 100) / 100;
  if (!(bill > 0)) return { ok: false, error: "Enter the bill amount." };
  const [m, p] = await Promise.all([memberOf(c, memberId), programOf(c)]);
  if (!m) return { ok: false, error: "Member not found." };
  if (!p.active) return { ok: false, error: "The loyalty program is paused." };
  const pts = pointsFor(p, m.lifetime_points, bill);
  const stamp = stampsOn(p) && m.stamps < p.stamps_need && (p.stamp_rule === "visit" || bill >= p.stamp_min_bill) ? 1 : 0;
  const s = str(staff, 40) || null;
  const rows: Omit<LedgerRow, "id" | "created_at">[] = [{ kind: "purchase", points: pts, stamps: stamp, bill, note: null, outlet_id: outletId, staff_name: s }];
  const res = await applyChange(c, m, { points: m.points + pts, lifetime_points: m.lifetime_points + pts, stamps: m.stamps + stamp, visits: m.visits + 1, spend: m.spend + bill, last_visit_at: new Date().toISOString() }, rows);
  if (res.ok) res.note = `+${pts} points${stamp ? " + 1 stamp" : ""} for ${m.name || "the member"}`;
  return res;
}

export async function addStamp(memberId: string, outletId: string | null, staff: string | null): Promise<CounterOut> {
  const c = await ctx();
  if ("error" in c) return { ok: false, error: c.error! };
  const [m, p] = await Promise.all([memberOf(c, memberId), programOf(c)]);
  if (!m) return { ok: false, error: "Member not found." };
  if (!stampsOn(p)) return { ok: false, error: "The stamp card is switched off." };
  if (m.stamps >= p.stamps_need) return { ok: false, error: "The card is full: give the reward first." };
  const res = await applyChange(c, m, { stamps: m.stamps + 1, last_visit_at: new Date().toISOString() }, [{ kind: "stamp", points: 0, stamps: 1, bill: null, note: null, outlet_id: outletId, staff_name: str(staff, 40) || null }]);
  if (res.ok) res.note = m.stamps + 1 >= p.stamps_need ? `Card full! ${p.stamps_reward} is ready` : `Stamp ${m.stamps + 1}/${p.stamps_need}`;
  return res;
}

export async function giveStampReward(memberId: string, outletId: string | null, staff: string | null): Promise<CounterOut> {
  const c = await ctx();
  if ("error" in c) return { ok: false, error: c.error! };
  const [m, p] = await Promise.all([memberOf(c, memberId), programOf(c)]);
  if (!m) return { ok: false, error: "Member not found." };
  if (m.stamps < p.stamps_need) return { ok: false, error: `${p.stamps_need - m.stamps} more stamps needed.` };
  const res = await applyChange(c, m, { stamps: 0, rewards_taken: m.rewards_taken + 1 }, [{ kind: "stamp_reward", points: 0, stamps: -m.stamps, bill: null, note: p.stamps_reward, outlet_id: outletId, staff_name: str(staff, 40) || null }]);
  if (res.ok) res.note = `${p.stamps_reward} given · new card started`;
  return res;
}

export async function giveReward(memberId: string, rewardId: string, outletId: string | null, staff: string | null): Promise<CounterOut> {
  const c = await ctx();
  if ("error" in c) return { ok: false, error: c.error! };
  const [m, { data: r }] = await Promise.all([memberOf(c, memberId), c.supabase.from("loyalty_rewards").select("name, points, active").eq("id", rewardId).eq("brand_id", c.profile.id).maybeSingle()]);
  if (!m || !r) return { ok: false, error: "Not found." };
  if (!r.active) return { ok: false, error: "This reward is switched off." };
  if (m.points < r.points) return { ok: false, error: `${r.points - m.points} more points needed.` };
  const res = await applyChange(c, m, { points: m.points - r.points, rewards_taken: m.rewards_taken + 1 }, [{ kind: "reward", points: -r.points, stamps: 0, bill: null, note: r.name, outlet_id: outletId, staff_name: str(staff, 40) || null }]);
  if (res.ok) res.note = `${r.name} given · ${m.points - r.points} points left`;
  return res;
}

/** Reverses counter changes made in the last 2 minutes. */
export async function undoLedger(ids: string[]): Promise<LResult> {
  const c = await ctx();
  if ("error" in c) return { ok: false, error: c.error! };
  const { data: rows } = await c.supabase.from("loyalty_ledger").select("id, member_id, kind, points, stamps, bill, created_at").eq("brand_id", c.profile.id).in("id", ids.slice(0, 10));
  if (!rows?.length) return { ok: false, error: "Nothing to undo." };
  if (rows.some((r) => Date.now() - new Date(r.created_at).getTime() > UNDO_MS)) return { ok: false, error: "Too late to undo (2 minutes)." };
  for (const r of rows) {
    const m = await memberOf(c, r.member_id);
    if (!m) continue;
    const change: Partial<Member> = { points: Math.max(0, m.points - r.points), stamps: Math.max(0, m.stamps - r.stamps) };
    if (r.points > 0) change.lifetime_points = Math.max(0, m.lifetime_points - r.points);
    if (r.kind === "purchase") Object.assign(change, { visits: Math.max(0, m.visits - 1), spend: Math.max(0, m.spend - Number(r.bill || 0)) });
    if (r.kind === "reward" || r.kind === "stamp_reward") change.rewards_taken = Math.max(0, m.rewards_taken - 1);
    await c.supabase.from("loyalty_members").update(change).eq("id", m.id);
    await c.supabase.from("loyalty_ledger").delete().eq("id", r.id);
  }
  refresh();
  return { ok: true, message: "Undone" };
}
