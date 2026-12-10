import { createClient } from "@/lib/supabase/server";
import type { AccountStatus, AccountType } from "@brandgills/shared";
import type { LocationScope } from "@/lib/admin/location";

// Platform-wide KPIs for the Admin Dashboard (proposal §4.18: "platform
// statistics, active users, campaigns, revenue, memberships, AI usage,
// pending approvals and operational KPIs").
//
// With no date range the numbers are "all time" (and the sign-up chart shows
// the last 14 days). With a range, every figure that has a date — people who
// joined, campaigns created, collaborations started, money moved, memberships
// sold, AI used — is counted inside that range only.

const DONE_STAGES = ["payment", "completion", "rating"];
const CLOSED_STAGES = [...DONE_STAGES, "declined", "cancelled"];
const LIVE_CAMPAIGN_STATUSES = ["published", "applications_open", "creator_selection", "negotiation", "agreement_pending", "in_progress", "content_review"];

export interface AdminDashboardData {
  period: { ranged: boolean; label: string; from: string | null; to: string | null };
  users: {
    total: number;
    active: number;
    newInPeriod: number;
    /** creator, brand, agency, sales, admin — these always add up to `total`. */
    byRole: Record<string, number>;
  };
  campaigns: { total: number; live: number; completed: number };
  collaborations: { active: number; completed: number; gmv: number };
  finance: { commission: number; escrowDeposits: number; payoutsReleased: number; withdrawalsPaid: number };
  /** Active plans right now — or, with a range, plans sold in it. */
  memberships: { count: number; sold: boolean };
  ai: { calls: number; credits: number };
  attention: { unsignedAgreements: number; overdueDeliverables: number; draftCampaigns: number };
  signupsByDay: { label: string; count: number }[];
  /** How the chart is grouped ("day" / "week" / "month"). */
  signupGrain: "day" | "week" | "month";
  /** Sign-ups in the equally long period before the charted one (for the trend). */
  signupsPrev: number;
  recentSignups: { id: string; account_type: AccountType; status: AccountStatus; full_name: string | null; business_name: string | null; username: string | null; created_at: string }[];
}

function sum(rows: { amount?: number | null; platform_fee?: number | null }[] | null, key: "amount" | "platform_fee" = "amount"): number {
  return (rows ?? []).reduce((s, r) => s + Number(r[key] ?? 0), 0);
}

const p2 = (n: number) => String(n).padStart(2, "0");
const dayKey = (d: Date) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
const mondayOf = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7));

export async function getAdminDashboardData(range?: { fromIso: string | null; toIso: string | null }, geo?: LocationScope): Promise<AdminDashboardData> {
  const supabase = await createClient();
  const now = new Date();
  const fromIso = range?.fromIso ?? null;
  const toIso = range?.toIso ?? null;
  const ranged = !!(fromIso || toIso);
  const today = now.toISOString().slice(0, 10);

  // The charted window: the chosen range, or the last 14 days.
  const periodEnd = toIso ? new Date(toIso) : now;
  const periodStart = fromIso ? new Date(fromIso) : new Date(new Date(periodEnd.getFullYear(), periodEnd.getMonth(), periodEnd.getDate() - 13));
  periodStart.setHours(0, 0, 0, 0);
  const spanDays = Math.max(1, Math.round((periodEnd.getTime() - periodStart.getTime()) / 86_400_000));
  const grain: "day" | "week" | "month" = spanDays <= 31 ? "day" : spanDays <= 180 ? "week" : "month";
  const prevEnd = new Date(periodStart.getTime() - 1);
  const prevStart = new Date(periodStart.getTime() - (periodEnd.getTime() - periodStart.getTime()));

  const fmtShort = (d: Date) => d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
  const label = ranged ? `${fromIso ? fmtShort(periodStart) : "Start"} – ${toIso ? fmtShort(periodEnd) : fmtShort(now)}` : "All time";

  /** Restrict a query to the chosen dates on `column` (no-op when no range). */
  const inRange = <T extends { gte: (c: string, v: string) => T; lte: (c: string, v: string) => T }>(q: T, column = "created_at"): T => {
    let out = q;
    if (fromIso) out = out.gte(column, fromIso);
    if (toIso) out = out.lte(column, toIso);
    return out;
  };
  const count = (q: PromiseLike<{ count: number | null }>) => q.then((r) => r.count ?? 0);

  // The location picked in the top bar narrows every number here: people by their own country
  // (and state / city), everything else by the person it belongs to: a campaign or deal by its
  // brand, money and AI use by their account, agreements and deliverables by the deal's brand.
  // (Typed loosely on purpose: Supabase's query types get too deep to follow through a generic helper.)
  type Narrowable = { eq: (c: string, v: string) => unknown; in: (c: string, v: string[]) => unknown };
  const narrow = <Q>(q: Q, filters: { eqCol?: string; eqVal?: string | null; inCol?: string; inVals?: string[] | null }): Q => {
    let out = q as unknown as Narrowable;
    if (filters.eqCol && filters.eqVal) out = out.eq(filters.eqCol, filters.eqVal) as Narrowable;
    if (filters.inCol && filters.inVals) out = out.in(filters.inCol, filters.inVals) as Narrowable;
    return out as unknown as Q;
  };
  const people = <Q>(q: Q): Q => narrow(q, { eqCol: "country", eqVal: geo?.country, inCol: "id", inVals: geo?.ids });
  /** The columns plus the join that lets a table be filtered by its owner's country. */
  const owned = <C extends string>(cols: C, join: string): C => (geo?.country ? ((cols + ", " + join) as C) : cols);
  const byOwner = <Q>(q: Q, countryCol: string, idCol: string): Q => narrow(q, { eqCol: countryCol, eqVal: geo?.country, inCol: idCol, inVals: geo?.ids });
  const profilesIn = (type?: string) => {
    let q = supabase.from("profiles").select("id", { count: "exact", head: true });
    if (type) q = q.eq("account_type", type);
    return inRange(people(q));
  };
  const profilesAll = () => people(supabase.from("profiles").select("id", { count: "exact", head: true }));
  const campaignsBase = () => byOwner(supabase.from("campaigns").select(owned("id", "profiles!inner(country)"), { count: "exact", head: true }), "profiles.country", "brand_id");
  const collabsCount = () => byOwner(supabase.from("collaborations").select(owned("id", "brand:profiles!brand_id!inner(country)"), { count: "exact", head: true }), "brand.country", "brand_id");
  const collabsRows = <C extends string>(cols: C) => byOwner(supabase.from("collaborations").select(owned(cols, "brand:profiles!brand_id!inner(country)")), "brand.country", "brand_id");
  const txBase = <C extends string>(cols: C) => byOwner(supabase.from("wallet_transactions").select(owned(cols, "profiles!inner(country)")), "profiles.country", "profile_id");
  const dealJoin = "collaborations!inner(brand_id, brand:profiles!brand_id!inner(country))";
  const campaignsIn = () => inRange(campaignsBase());
  const since30 = new Date(now.getTime() - 30 * 86_400_000).toISOString();

  const [
    total,
    active,
    newInPeriod,
    creators,
    brands,
    agencies,
    sales,
    admins,
    campaignsTotal,
    campaignsLive,
    campaignsCompleted,
    collabsActive,
    { data: doneCollabs },
    { data: payouts },
    { data: escrow },
    { data: withdrawals },
    membershipsCount,
    { data: aiRows },
    unsignedAgreements,
    overdueDeliverables,
    draftCampaigns,
    { data: recentSignups },
    { data: signupRows },
    signupsPrev,
  ] = await Promise.all([
    count(profilesIn()),
    count(profilesIn().eq("status", "active")),
    // "New" = joined in the chosen range, or in the last 30 days when there is none.
    count(ranged ? profilesIn() : profilesAll().gte("created_at", since30)),
    count(profilesIn("creator")),
    count(profilesIn("brand")),
    count(profilesIn("agency")),
    count(profilesIn("sales")),
    count(profilesIn("admin")),
    count(campaignsIn()),
    count(campaignsIn().in("status", LIVE_CAMPAIGN_STATUSES)),
    count(campaignsIn().eq("status", "completed")),
    count(inRange(collabsCount()).not("stage", "in", `(${CLOSED_STAGES.join(",")})`)),
    inRange(collabsRows("amount").in("stage", DONE_STAGES)).limit(5000),
    inRange(txBase("amount, platform_fee").eq("type", "collaboration_payout")).limit(5000),
    inRange(txBase("amount").eq("type", "escrow_deposit")).limit(5000),
    inRange(byOwner(supabase.from("withdrawal_requests").select(owned("amount, platform_fee", "profiles!withdrawal_requests_creator_id_fkey!inner(country)")), "profiles.country", "creator_id").eq("status", "paid"), "processed_at").limit(5000),
    ranged
      ? count(inRange(byOwner(supabase.from("membership_subscriptions").select(owned("id", "profiles!inner(country)"), { count: "exact", head: true }), "profiles.country", "profile_id")))
      : count(profilesAll().gt("membership_expires_at", now.toISOString())),
    (ranged
      ? inRange(byOwner(supabase.from("ai_usage_logs").select(owned("credits_used", "profiles!inner(country)")), "profiles.country", "profile_id"))
      : byOwner(supabase.from("ai_usage_logs").select(owned("credits_used", "profiles!inner(country)")), "profiles.country", "profile_id").gte("created_at", since30)
    ).limit(10000),
    count(byOwner(supabase.from("agreements").select(owned("id", dealJoin), { count: "exact", head: true }), "collaborations.brand.country", "collaborations.brand_id").eq("status", "pending_signature")),
    count(byOwner(supabase.from("deliverables").select(owned("id", dealJoin), { count: "exact", head: true }), "collaborations.brand.country", "collaborations.brand_id").lt("due_date", today).in("status", ["pending", "revision_requested"])),
    count(campaignsBase().eq("status", "draft")),
    inRange(people(supabase.from("profiles").select("id, account_type, status, full_name, business_name, username, created_at")))
      .order("created_at", { ascending: false })
      .limit(8),
    people(supabase.from("profiles").select("created_at")).gte("created_at", periodStart.toISOString()).lte("created_at", periodEnd.toISOString()).limit(20000),
    count(profilesAll().gte("created_at", prevStart.toISOString()).lte("created_at", prevEnd.toISOString())),
  ]);

  // ---- sign-up chart: one point per day / week / month of the window ----
  const keyOf = (d: Date) => (grain === "day" ? dayKey(d) : grain === "week" ? dayKey(mondayOf(d)) : `${d.getFullYear()}-${p2(d.getMonth() + 1)}`);
  const perBucket = new Map<string, number>();
  for (const r of (signupRows ?? []) as { created_at: string }[]) {
    const k = keyOf(new Date(r.created_at));
    perBucket.set(k, (perBucket.get(k) ?? 0) + 1);
  }
  const signupsByDay: { label: string; count: number }[] = [];
  if (grain === "day") {
    for (let d = new Date(periodStart); d <= periodEnd; d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1)) {
      signupsByDay.push({ label: d.toLocaleDateString("en-IN", { day: "2-digit", month: "short" }), count: perBucket.get(dayKey(d)) ?? 0 });
    }
  } else if (grain === "week") {
    for (let d = mondayOf(periodStart); d <= periodEnd; d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 7)) {
      signupsByDay.push({ label: d.toLocaleDateString("en-IN", { day: "2-digit", month: "short" }), count: perBucket.get(dayKey(d)) ?? 0 });
    }
  } else {
    for (let d = new Date(periodStart.getFullYear(), periodStart.getMonth(), 1); d <= periodEnd; d = new Date(d.getFullYear(), d.getMonth() + 1, 1)) {
      signupsByDay.push({ label: d.toLocaleDateString("en-IN", { month: "short", year: "2-digit" }), count: perBucket.get(keyOf(d)) ?? 0 });
    }
  }

  const byRole: Record<string, number> = { creator: creators, brand: brands, agency: agencies, sales, admin: admins };
  // Anything that isn't one of the five roles shows up as "Other", so the split always adds up to the total.
  const other = total - (creators + brands + agencies + sales + admins);
  if (other > 0) byRole.other = other;

  // Fees charged to brands (net of those returned on cancelled deals) count as platform revenue too.
  const { data: brandFeeRows } = await inRange(txBase("amount, type").in("type", ["brand_platform_fee", "brand_fee_refund"])).limit(5000);
  const brandFeeNet = ((brandFeeRows ?? []) as { amount: number; type: string }[]).reduce((s, r) => s + (r.type === "brand_platform_fee" ? Number(r.amount) : -Number(r.amount)), 0);
  // Same sources as Admin → Reports, so both pages show the same Platform Revenue:
  // the creator fee on withdrawals, credit packs and memberships sold count too.
  const ownerRows = <C extends string>(table: string, cols: C) => byOwner(supabase.from(table).select(owned(cols, "profiles!inner(country)")), "profiles.country", "profile_id");
  const [{ data: withdrawalFeeRows }, { data: creditRows }, { data: membershipRows }] = await Promise.all([
    inRange(txBase("platform_fee").eq("type", "withdrawal").gt("platform_fee", 0)).limit(20000),
    inRange(ownerRows("credit_transactions", "price_inr").eq("type", "credit_purchase")).limit(20000),
    inRange(ownerRows("membership_subscriptions", "price_inr")).limit(20000),
  ]);
  const priceSum = (rows: unknown) => ((rows ?? []) as { price_inr: number | null }[]).reduce((s, r) => s + Number(r.price_inr ?? 0), 0);
  const platformRevenue = sum(payouts, "platform_fee") + sum(withdrawalFeeRows as { platform_fee: number | null }[] | null, "platform_fee") + brandFeeNet + priceSum(creditRows) + priceSum(membershipRows);

  return {
    period: { ranged, label, from: fromIso, to: toIso },
    users: { total, active, newInPeriod, byRole },
    campaigns: { total: campaignsTotal, live: campaignsLive, completed: campaignsCompleted },
    collaborations: { active: collabsActive, completed: (doneCollabs ?? []).length, gmv: sum(doneCollabs) },
    finance: {
      // Creator fee: on paid withdrawals now (older payouts held it back at release).
      commission: platformRevenue,
      escrowDeposits: sum(escrow),
      payoutsReleased: sum(payouts),
      withdrawalsPaid: sum(withdrawals),
    },
    memberships: { count: membershipsCount, sold: ranged },
    ai: {
      calls: (aiRows ?? []).length,
      credits: ((aiRows ?? []) as { credits_used: number }[]).reduce((s, r) => s + (r.credits_used ?? 0), 0),
    },
    attention: { unsignedAgreements, overdueDeliverables, draftCampaigns },
    signupsByDay,
    signupGrain: grain,
    signupsPrev,
    recentSignups: (recentSignups ?? []) as AdminDashboardData["recentSignups"],
  };
}
