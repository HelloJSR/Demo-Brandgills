import "server-only";
import { cache } from "react";
import { headers } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getPlatformSettings } from "@/lib/platform-settings";
import { BUSINESS_TYPE_LABEL, businessTypeOf, isFranchiseSale, isTeamSale, type FranchiseKind, type Profile, type ReferralSale } from "@brandgills/shared";

// Sales portal data (§4.22). The member's own sales/targets are read with
// their session (RLS: owner reads own). Their downline, the customers who
// joined through their link and the team's sales are read with the service
// role, scoped strictly to this member's subtree (My Team shows each
// downline member's own sales; customers' contact details never leave).

export interface SalesMemberNode {
  id: string;
  name: string;
  status: string;
  referralCode: string | null;
  sponsorId: string | null;
  joinedAt: string;
  /** Depth under the viewer (1 = direct recruit). */
  depth: number;
  mobile: string | null;
  /** Their own commission rate; null = the admin standard rate. */
  commissionPct: number | null;
}

/** Details kept for agents added from My Team (migration 0064). */
export interface AgentDetailsLite {
  profile_id: string;
  added_by: string | null;
  email: string | null;
  photo_url: string | null;
  city: string | null;
  country: string | null;
  territory: string | null;
  engagement: string | null;
  joining_date: string | null;
  activated_at: string | null;
  login_sent_at: string | null;
}

export interface ReferredCustomer {
  id: string;
  name: string;
  accountType: string;
  /** "Creator", "Brand", "Agency" or "Agent". */
  kind: string;
  status: string;
  joinedAt: string;
  membershipPlan: string | null;
  /** Confirmed direct sales to this customer (by the viewer, or by the team member who sourced them). */
  purchases: number;
  revenue: number;
  /** "direct" = sourced by the viewer; "network" = sourced by a member of their team. */
  source: "direct" | "network";
  /** Network accounts: the team member who sourced them and their depth under the viewer. */
  agentId: string | null;
  agentName: string | null;
  level: number;
  /** The viewer's override % on a network account (null for direct). */
  overridePct: number | null;
  /** What the viewer has earned from this account: direct commission, or team override. */
  earned: number;
  /** Registered country (code) and the place on their profile (a creator's location, a brand's headquarters). */
  country: string | null;
  place: string | null;
}

export interface TeamSaleLite {
  id: string;
  sales_id: string;
  customer_id: string | null;
  item_label: string;
  customer_name: string | null;
  status: string;
  sale_amount: number;
  item_type: string;
  created_at: string;
}

/** How many levels of the team's customers appear under Network accounts. */
export const NETWORK_DEPTH = 2;

/** How a commission status reads to sales members ("approved" = confirmed and added to their earnings). */
export function commissionStatusLabel(status: string): string {
  if (status === "approved") return "Completed";
  // Waiting for the admin to check the order / invoice.
  if (status === "pending") return "Pending review";
  return status.charAt(0).toUpperCase() + status.slice(1);
}

const LIVE = ["pending", "approved", "paid"];
export const isLive = (s: { status: string }) => LIVE.includes(s.status);
/** A target counts the member's own sales — and, for a Franchise Partner, the other sales in their area. */
export const countsForTarget = (s: Pick<ReferralSale, "level" | "franchise_kind">) => s.level === 0 || isFranchiseSale(s);
export const monthStartIso = () => new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), 1)).toISOString().slice(0, 10);

async function origin(): Promise<string> {
  if (process.env.NEXT_PUBLIC_APP_URL) return process.env.NEXT_PUBLIC_APP_URL.replace(/\/$/, "");
  const h = await headers();
  return `${h.get("x-forwarded-proto") ?? "https"}://${h.get("x-forwarded-host") ?? h.get("host") ?? "brandgills.com"}`;
}

export const getSalesContext = cache(async (me: Profile) => {
  const supabase = await createClient();
  const admin = createAdminClient();

  const [{ data: sales }, { data: targets }, { data: members }, { data: customerRows }, base, settings, { data: franchiseRow }] = await Promise.all([
    supabase.from("referral_sales").select("*").eq("sales_id", me.id).order("created_at", { ascending: false }).limit(5000),
    supabase.from("sales_targets").select("period_start, target_amount, note, banner_url").eq("sales_id", me.id).order("period_start", { ascending: false }).limit(24),
    admin.from("profiles").select("id, full_name, business_name, username, status, referral_code, referred_by, created_at, mobile, sales_commission_pct").eq("account_type", "sales").limit(5000),
    admin.from("profiles").select("id, full_name, business_name, username, account_type, status, created_at, membership_plan, metadata, country").eq("referred_by", me.id).neq("account_type", "sales").order("created_at", { ascending: false }).limit(5000),
    origin(),
    getPlatformSettings(),
    // Their State / Country Franchise Partner role (migration 0080; a missing table just means none).
    supabase.from("franchise_partners").select("kind, country, state, commission_pct").eq("profile_id", me.id).maybeSingle(),
  ]);

  // Downline: walk sponsor links down from the viewer.
  type M = { id: string; full_name: string | null; business_name: string | null; username: string | null; status: string; referral_code: string | null; referred_by: string | null; created_at: string; mobile: string | null; sales_commission_pct: number | null };
  const all = (members ?? []) as M[];
  const kidsOf = new Map<string, M[]>();
  for (const m of all) if (m.referred_by) kidsOf.set(m.referred_by, [...(kidsOf.get(m.referred_by) ?? []), m]);
  const team: SalesMemberNode[] = [];
  const walk = (id: string, depth: number, seen: Set<string>) => {
    for (const k of kidsOf.get(id) ?? []) {
      if (seen.has(k.id)) continue;
      seen.add(k.id);
      team.push({ id: k.id, name: k.full_name || k.business_name || k.username || "Member", status: k.status, referralCode: k.referral_code, sponsorId: k.referred_by, joinedAt: k.created_at, depth, mobile: k.mobile, commissionPct: k.sales_commission_pct == null ? null : Number(k.sales_commission_pct) });
      walk(k.id, depth + 1, seen);
    }
  };
  walk(me.id, 1, new Set([me.id]));

  const teamIds = team.map((t) => t.id);
  const mySales = (sales ?? []) as ReferralSale[];

  // Network accounts: customers sourced by the viewer's team two levels deep
  // (their recruits, and their recruits' recruits), plus any other member the
  // viewer has already earned an override from.
  const overridePcts = settings.sales.override_pcts ?? [];
  const earnedFrom = new Set(mySales.filter((s) => isTeamSale(s) && s.earned_from_id).map((s) => s.earned_from_id as string));
  const networkAgents = team.filter((t) => t.depth <= NETWORK_DEPTH || earnedFrom.has(t.id));

  const monthStart = monthStartIso();
  const [{ data: teamSales }, { data: teamTargets }, { data: details }, { data: networkRows }] = await Promise.all([
    teamIds.length
      ? admin.from("referral_sales").select("id, sales_id, customer_id, status, sale_amount, item_type, item_label, customer_name, created_at").in("sales_id", teamIds).eq("level", 0).limit(10000)
      : Promise.resolve({ data: [] as TeamSaleLite[] }),
    teamIds.length ? admin.from("sales_targets").select("sales_id, target_amount").in("sales_id", teamIds).eq("period_start", monthStart) : Promise.resolve({ data: [] }),
    // Missing table (migration 0064 not run yet) just means no extra details.
    teamIds.length
      ? admin.from("sales_agent_details").select("profile_id, added_by, email, photo_url, city, country, territory, engagement, joining_date, activated_at, login_sent_at").in("profile_id", teamIds)
      : Promise.resolve({ data: [] as AgentDetailsLite[] }),
    networkAgents.length
      ? admin
          .from("profiles")
          .select("id, full_name, business_name, username, account_type, status, created_at, membership_plan, metadata, referred_by, country")
          .in("referred_by", networkAgents.map((t) => t.id))
          .neq("account_type", "sales")
          .order("created_at", { ascending: false })
          .limit(5000)
      : Promise.resolve({ data: [] }),
  ]);

  type CustomerRow = { id: string; full_name: string | null; business_name: string | null; username: string | null; account_type: string; status: string; created_at: string; membership_plan: string | null; metadata: Record<string, unknown> | null; referred_by?: string | null; country: string | null };

  // Where each customer is: a creator's profile location, a brand's headquarters.
  const customerIds = [...((customerRows ?? []) as CustomerRow[]), ...((networkRows ?? []) as CustomerRow[])].map((c) => c.id);
  const placeOf = new Map<string, string>();
  for (let i = 0; i < customerIds.length; i += 150) {
    const chunk = customerIds.slice(i, i + 150);
    const [{ data: cp }, { data: bp }] = await Promise.all([
      admin.from("creator_profiles").select("profile_id, location").in("profile_id", chunk),
      admin.from("brand_profiles").select("profile_id, headquarters").in("profile_id", chunk),
    ]);
    for (const r of (cp ?? []) as { profile_id: string; location: string | null }[]) if (r.location) placeOf.set(r.profile_id, r.location);
    for (const r of (bp ?? []) as { profile_id: string; headquarters: string | null }[]) if (r.headquarters) placeOf.set(r.profile_id, r.headquarters);
  }
  const sum = (list: { sale_amount?: number; commission_amount?: number }[], k: "sale_amount" | "commission_amount") => list.reduce((s, x) => s + Number(x[k] ?? 0), 0);
  const account = (c: CustomerRow) => ({
    id: c.id,
    name: c.business_name || c.full_name || c.username || "Customer",
    accountType: c.account_type,
    kind: c.account_type === "creator" ? "Creator" : BUSINESS_TYPE_LABEL[businessTypeOf(c.metadata)],
    status: c.status,
    joinedAt: c.created_at,
    membershipPlan: c.membership_plan,
    country: c.country,
    place: placeOf.get(c.id) ?? null,
  });

  const direct = mySales.filter((s) => s.level === 0);
  const customers: ReferredCustomer[] = ((customerRows ?? []) as CustomerRow[]).map((c) => {
    const bought = direct.filter((s) => s.customer_id === c.id && isLive(s));
    return {
      ...account(c),
      purchases: bought.length,
      revenue: sum(bought, "sale_amount"),
      source: "direct",
      agentId: null,
      agentName: null,
      level: 0,
      overridePct: null,
      earned: sum(bought, "commission_amount"),
    };
  });

  const agentById = new Map(team.map((t) => [t.id, t]));
  const liveTeamSales = ((teamSales ?? []) as TeamSaleLite[]).filter(isLive);
  const overrides = mySales.filter((s) => isTeamSale(s) && isLive(s));
  const networkCustomers: ReferredCustomer[] = ((networkRows ?? []) as CustomerRow[]).map((c) => {
    const agent = c.referred_by ? agentById.get(c.referred_by) : undefined;
    const bought = liveTeamSales.filter((s) => s.customer_id === c.id && s.sales_id === c.referred_by);
    const depth = agent?.depth ?? 0;
    return {
      ...account(c),
      purchases: bought.length,
      revenue: sum(bought, "sale_amount"),
      source: "network",
      agentId: agent?.id ?? null,
      agentName: agent?.name ?? null,
      level: depth,
      overridePct: depth >= 1 && depth <= overridePcts.length ? Number(overridePcts[depth - 1]) : null,
      earned: sum(overrides.filter((s) => s.customer_id === c.id), "commission_amount"),
    };
  });

  const code = me.referral_code;
  return {
    code,
    link: code ? `${base}/register?ref=${code}` : null,
    sales: mySales,
    targets: ((targets ?? []) as { period_start: string; target_amount: number; note?: string | null; banner_url?: string | null }[]).map((t) => ({ period: t.period_start, amount: Number(t.target_amount), note: t.note ?? null, banner: t.banner_url ?? null })),
    team,
    teamSales: (teamSales ?? []) as TeamSaleLite[],
    details: new Map(((details ?? []) as AgentDetailsLite[]).map((d) => [d.profile_id, d])),
    teamTargets: new Map(((teamTargets ?? []) as { sales_id: string; target_amount: number }[]).map((t) => [t.sales_id, Number(t.target_amount)])),
    customers,
    networkCustomers,
    overridePcts,
    franchise: franchiseRow ? { kind: franchiseRow.kind as FranchiseKind, country: franchiseRow.country as string, state: (franchiseRow.state as string | null) ?? null, pct: Number(franchiseRow.commission_pct) } : null,
  };
});

export type SalesContext = Awaited<ReturnType<typeof getSalesContext>>;

/** Does this customer belong to the country / state / city picked in the top bar? */
export function inSalesLocation(c: Pick<ReferredCustomer, "country" | "place">, loc: { country: string; state: string; city: string } | null): boolean {
  if (!loc?.country) return true;
  if (c.country !== loc.country) return false;
  const place = (c.place ?? "").toLowerCase();
  if (loc.state && !place.includes(loc.state.toLowerCase())) return false;
  if (loc.city && !place.includes(loc.city.toLowerCase())) return false;
  return true;
}

/**
 * The context narrowed to one place: customers registered there, and the
 * sales made to them. The team itself is not narrowed. With no place picked
 * it is returned unchanged.
 */
export function scopeSalesContext(ctx: SalesContext, loc: { country: string; state: string; city: string } | null): SalesContext {
  if (!loc?.country) return ctx;
  const customers = ctx.customers.filter((c) => inSalesLocation(c, loc));
  const networkCustomers = ctx.networkCustomers.filter((c) => inSalesLocation(c, loc));
  const ids = new Set([...customers, ...networkCustomers].map((c) => c.id));
  return {
    ...ctx,
    customers,
    networkCustomers,
    sales: ctx.sales.filter((s) => !!s.customer_id && ids.has(s.customer_id)),
    teamSales: ctx.teamSales.filter((s) => !!s.customer_id && ids.has(s.customer_id)),
  };
}

/**
 * The context narrowed to a date range (the custom date filter): accounts that
 * signed up and sales made between the two days. With no dates it is unchanged.
 */
export function scopeSalesDates(ctx: SalesContext, fromIso: string | null, toIso: string | null): SalesContext {
  if (!fromIso && !toIso) return ctx;
  const inRange = (iso: string) => (!fromIso || iso >= fromIso) && (!toIso || iso <= toIso);
  return {
    ...ctx,
    customers: ctx.customers.filter((c) => inRange(c.joinedAt)),
    networkCustomers: ctx.networkCustomers.filter((c) => inRange(c.joinedAt)),
    sales: ctx.sales.filter((s) => inRange(s.created_at)),
    teamSales: ctx.teamSales.filter((s) => inRange(s.created_at)),
  };
}

/** Headline numbers (§4.22: referrals, leads, confirmed/cancelled, conversion, commission by status). */
export function salesSummary(ctx: SalesContext) {
  const direct = ctx.sales.filter((s) => s.level === 0);
  const confirmed = direct.filter(isLive);
  const cancelled = direct.filter((s) => s.status === "rejected" || s.status === "cancelled");
  const sum = (list: ReferralSale[], k: "sale_amount" | "commission_amount") => list.reduce((s, r) => s + Number(r[k]), 0);
  const by = (st: string) => ctx.sales.filter((s) => s.status === st);
  const buyers = ctx.customers.filter((c) => c.purchases > 0).length;
  const monthStart = monthStartIso();
  const monthRevenue = sum(confirmed.filter((s) => s.created_at >= monthStart), "sale_amount");
  const target = ctx.targets.find((t) => t.period === monthStart)?.amount ?? null;
  const targetAchieved = sum(ctx.sales.filter((s) => countsForTarget(s) && isLive(s) && s.created_at >= monthStart), "sale_amount");
  return {
    referrals: ctx.customers.length,
    leads: ctx.customers.length - buyers,
    confirmed: confirmed.length,
    cancelled: cancelled.length,
    conversion: ctx.customers.length ? Math.round((buyers / ctx.customers.length) * 100) : null,
    revenue: sum(confirmed, "sale_amount"),
    earned: sum(ctx.sales.filter(isLive), "commission_amount"),
    pending: sum(by("pending"), "commission_amount"),
    approved: sum(by("approved"), "commission_amount"),
    paid: sum(by("paid"), "commission_amount"),
    rejected: sum(by("rejected"), "commission_amount"),
    teamEarned: sum(ctx.sales.filter((s) => isTeamSale(s) && isLive(s)), "commission_amount"),
    franchiseEarned: sum(ctx.sales.filter((s) => isFranchiseSale(s) && isLive(s)), "commission_amount"),
    franchiseMonth: sum(ctx.sales.filter((s) => isFranchiseSale(s) && isLive(s) && s.created_at >= monthStart), "commission_amount"),
    monthRevenue,
    target,
    targetAchieved,
    targetPct: target ? Math.min(999, Math.round((targetAchieved / target) * 100)) : null,
  };
}

/** Last `n` months of own confirmed revenue + commission earned, oldest first. */
export function monthlySeries(ctx: SalesContext, n = 6) {
  const now = new Date();
  return Array.from({ length: n }, (_, i) => {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - (n - 1 - i), 1));
    const key = d.toISOString().slice(0, 7);
    const inMonth = ctx.sales.filter((s) => s.created_at.slice(0, 7) === key && isLive(s));
    return {
      label: d.toLocaleDateString("en-GB", { month: "short" }),
      revenue: inMonth.filter((s) => s.level === 0).reduce((s, r) => s + Number(r.sale_amount), 0),
      commission: inMonth.reduce((s, r) => s + Number(r.commission_amount), 0),
    };
  });
}
