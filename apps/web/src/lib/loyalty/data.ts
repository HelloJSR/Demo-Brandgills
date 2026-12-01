import "server-only";
import { createClient } from "@/lib/supabase/server";
import { DEFAULT_PROGRAM, cleanProgram, type Coupon, type LedgerRow, type LoyaltyProgram, type Member, type Reward } from "@/lib/loyalty/types";

// Loyalty, Coupons & Wallet card: what the brand pages read (row level
// security keeps each brand to its own rows).

const MEMBER_COLS = "id, mobile, name, birthday, points, lifetime_points, stamps, visits, spend, rewards_taken, wallet, home_outlet_id, joined_at, last_visit_at, comeback_sent_at";
const COUPON_COLS = "id, name, type, value, product, product_cost, min_spend, starts_on, ends_on, per_customer, total_limit, outlet_ids, mode, shared_code, target, status, created_at";

/** The brand's WiFi guests' tags by mobile number (WiFi Marketing → Customers). Empty before migration 0091. */
export async function getGuestTagsByMobile(brandId: string): Promise<Map<string, string[]>> {
  const supabase = await createClient();
  const out = new Map<string, string[]>();
  for (let from = 0; from < 50000; from += 1000) {
    const { data, error } = await supabase.from("wifi_guests").select("mobile, tags").eq("brand_id", brandId).range(from, from + 999);
    if (error || !data) break;
    for (const r of data as { mobile: string; tags: string[] | null }[]) if (r.tags?.length) out.set(r.mobile, r.tags);
    if (data.length < 1000) break;
  }
  return out;
}

/** True until migration 0088 has been run. */
export async function loyaltyMissingMigration(): Promise<boolean> {
  const supabase = await createClient();
  const { error } = await supabase.from("loyalty_programs").select("brand_id").limit(1);
  return !!error && (error.code === "42P01" || error.code === "PGRST205" || /does not exist|schema cache/i.test(error.message));
}

export async function getProgram(brandId: string): Promise<LoyaltyProgram> {
  const supabase = await createClient();
  const { data } = await supabase.from("loyalty_programs").select("*").eq("brand_id", brandId).maybeSingle();
  return data ? cleanProgram(data as Partial<LoyaltyProgram>) : DEFAULT_PROGRAM;
}

export async function getRewards(brandId: string): Promise<Reward[]> {
  const supabase = await createClient();
  const { data } = await supabase.from("loyalty_rewards").select("id, name, points, icon, cost, active").eq("brand_id", brandId).order("points");
  return ((data ?? []) as Reward[]).map((r) => ({ ...r, cost: Number(r.cost) }));
}

export async function getMembers(brandId: string, max = 10000): Promise<Member[]> {
  const supabase = await createClient();
  const out: Member[] = [];
  for (let from = 0; from < max; from += 1000) {
    const { data } = await supabase.from("loyalty_members").select(MEMBER_COLS).eq("brand_id", brandId).order("last_visit_at", { ascending: false, nullsFirst: false }).range(from, from + 999);
    out.push(...((data ?? []) as Member[]).map((m) => ({ ...m, spend: Number(m.spend) })));
    if (!data || data.length < 1000) break;
  }
  return out;
}

export async function getCoupons(brandId: string): Promise<Coupon[]> {
  const supabase = await createClient();
  const { data } = await supabase.from("loyalty_coupons").select(COUPON_COLS).eq("brand_id", brandId).order("created_at", { ascending: false });
  return ((data ?? []) as Coupon[]).map((c) => ({ ...c, value: Number(c.value), product_cost: Number(c.product_cost), min_spend: Number(c.min_spend), outlet_ids: c.outlet_ids ?? [] }));
}

export interface CouponStats {
  codes: number;
  used: number;
  discount: number;
  sales: number;
}
/** Codes given, times used, discount and sales per coupon. */
export async function getCouponStats(brandId: string): Promise<Record<string, CouponStats>> {
  const supabase = await createClient();
  const stats: Record<string, CouponStats> = {};
  const add = (id: string) => (stats[id] ??= { codes: 0, used: 0, discount: 0, sales: 0 });
  for (let from = 0; from < 100000; from += 1000) {
    const { data } = await supabase.from("loyalty_coupon_codes").select("coupon_id").eq("brand_id", brandId).range(from, from + 999);
    (data ?? []).forEach((r) => add(r.coupon_id).codes++);
    if (!data || data.length < 1000) break;
  }
  for (let from = 0; from < 100000; from += 1000) {
    const { data } = await supabase.from("loyalty_redemptions").select("coupon_id, bill, discount").eq("brand_id", brandId).range(from, from + 999);
    (data ?? []).forEach((r) => {
      const s = add(r.coupon_id);
      s.used++;
      s.discount += Number(r.discount);
      s.sales += Number(r.bill);
    });
    if (!data || data.length < 1000) break;
  }
  return stats;
}

export interface CodeRow {
  id: string;
  code: string;
  member_id: string | null;
  used: boolean;
}
export async function getCouponCodes(brandId: string, couponId: string): Promise<CodeRow[]> {
  const supabase = await createClient();
  const [{ data: codes }, { data: used }] = await Promise.all([
    supabase.from("loyalty_coupon_codes").select("id, code, member_id").eq("brand_id", brandId).eq("coupon_id", couponId).order("created_at").limit(5000),
    supabase.from("loyalty_redemptions").select("code_id").eq("brand_id", brandId).eq("coupon_id", couponId).not("code_id", "is", null).limit(5000),
  ]);
  const usedSet = new Set((used ?? []).map((u) => u.code_id));
  return (codes ?? []).map((c) => ({ ...c, used: usedSet.has(c.id) }));
}

export async function getLedger(brandId: string, memberId: string, limit = 30): Promise<LedgerRow[]> {
  const supabase = await createClient();
  const { data } = await supabase.from("loyalty_ledger").select("id, kind, points, stamps, bill, note, outlet_id, staff_name, created_at").eq("brand_id", brandId).eq("member_id", memberId).order("created_at", { ascending: false }).limit(limit);
  return (data ?? []) as LedgerRow[];
}

export interface RecentActivity {
  id: string;
  what: string;
  detail: string;
  at: string;
  kind: "coupon" | "points" | "reward" | "stamp";
}
/** The latest coupons and points the counter handled, newest first. */
export async function getRecentActivity(brandId: string, limit = 8): Promise<RecentActivity[]> {
  const supabase = await createClient();
  const [{ data: red }, { data: led }] = await Promise.all([
    supabase.from("loyalty_redemptions").select("id, discount, bill, staff_name, created_at, coupon:loyalty_coupons(name), member:loyalty_members(name)").eq("brand_id", brandId).order("created_at", { ascending: false }).limit(limit),
    supabase.from("loyalty_ledger").select("id, kind, points, stamps, bill, note, staff_name, created_at, member:loyalty_members(name)").eq("brand_id", brandId).in("kind", ["purchase", "reward", "stamp", "stamp_reward"]).order("created_at", { ascending: false }).limit(limit),
  ]);
  type One<T> = T | T[] | null;
  const one = <T,>(v: One<T>): T | null => (Array.isArray(v) ? v[0] ?? null : v);
  const rows: RecentActivity[] = [
    ...((red ?? []) as unknown as { id: string; discount: number; bill: number; staff_name: string | null; created_at: string; coupon: One<{ name: string }>; member: One<{ name: string | null }> }[]).map((r) => ({
      id: r.id,
      kind: "coupon" as const,
      what: `${one(r.coupon)?.name ?? "Coupon"} redeemed`,
      detail: [one(r.member)?.name, Number(r.discount) ? `AED ${Number(r.discount).toFixed(2)} off` : null, r.staff_name].filter(Boolean).join(" · "),
      at: r.created_at,
    })),
    ...((led ?? []) as unknown as { id: string; kind: string; points: number; stamps: number; bill: number | null; note: string | null; staff_name: string | null; created_at: string; member: One<{ name: string | null }> }[]).map((r) => ({
      id: r.id,
      kind: (r.kind === "purchase" ? "points" : r.kind === "stamp" ? "stamp" : "reward") as RecentActivity["kind"],
      what: r.kind === "purchase" ? `${r.points} points to ${one(r.member)?.name ?? "a member"}` : r.kind === "stamp" ? `Stamp for ${one(r.member)?.name ?? "a member"}` : `${r.note ?? "Reward"} for ${one(r.member)?.name ?? "a member"}`,
      detail: [r.bill ? `bill AED ${Number(r.bill).toFixed(2)}` : null, r.staff_name].filter(Boolean).join(" · "),
      at: r.created_at,
    })),
  ];
  return rows.sort((a, b) => b.at.localeCompare(a.at)).slice(0, limit);
}

export async function getStaff(brandId: string): Promise<{ id: string; name: string; active: boolean }[]> {
  const supabase = await createClient();
  const { data } = await supabase.from("loyalty_staff").select("id, name, active").eq("brand_id", brandId).order("created_at");
  return data ?? [];
}

export async function getCardUpdates(brandId: string) {
  const supabase = await createClient();
  const { data } = await supabase.from("loyalty_card_updates").select("id, title, body, audience, recipients, created_at").eq("brand_id", brandId).order("created_at", { ascending: false }).limit(10);
  return data ?? [];
}

export async function getStores(brandId: string): Promise<{ id: string; name: string }[]> {
  const supabase = await createClient();
  const { data } = await supabase.from("wifi_outlets").select("id, name").eq("brand_id", brandId).order("created_at");
  return data ?? [];
}

/** "YYYY-MM-DD" today in a time zone. */
export function todayIn(tz: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}
export function nowMs(): number {
  return Date.now();
}
