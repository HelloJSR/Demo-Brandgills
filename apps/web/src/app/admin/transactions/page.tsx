import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { DataTable } from "@/components/ui/DataTable";
import { DateCell, PersonCell } from "@/components/ui/cells";
import { Icon, type IconName } from "@/components/icons/Icon";
import { DateRangeFilter } from "@/components/admin/DateRangeFilter";
import { createAdminClient } from "@/lib/supabase/admin";
import { ExportCsvButton } from "@/components/ui/ExportCsvButton";
import { BarChart, Donut, Sparkline } from "@/components/admin/AdminCharts";
import { FilterBar, Pagination, StatusBadge } from "@/components/admin/AdminUi";
import { PAGE_SIZE, dateRange, displayName, getProfilesMap, humanize, pageFrom, sanitizeSearch } from "@/lib/admin/data";
import { fmtDate, fmtDateTime, initialsOf } from "@/lib/format";
import { getLocationScope, intersectIds } from "@/lib/admin/location";
import { getAdminMoney } from "@/lib/admin/money";

type Search = { ledger?: string; role?: string; q?: string; user?: string; type?: string; direction?: string; status?: string; grain?: string; range?: string; from?: string; to?: string; page?: string };

interface TxRow {
  id: string;
  profile_id: string;
  type: string;
  description: string;
  amount: number;
  direction: "credit" | "debit";
  created_at: string;
  collaboration_id?: string | null;
  platform_fee?: number | null;
  price_inr?: number | null;
}

interface SaleRow {
  id: string;
  sales_id: string;
  customer_name: string | null;
  item_label: string;
  sale_amount: number;
  commission_amount: number;
  status: string;
  created_at: string;
}

type Ledger = "wallet" | "credits" | "sales";

const WALLET_TYPES = [
  "escrow_deposit",
  "escrow_hold",
  "escrow_refund",
  // Secured with a paid campaign (budget + brand fee), the brand fee held with a deal, paid over or returned.
  "campaign_escrow_lock",
  "campaign_escrow_refund",
  "brand_fee_hold",
  "brand_platform_fee",
  "brand_fee_hold_refund",
  "collaboration_payout",
  "withdrawal",
  "withdrawal_reversal",
  "refund",
  "admin_credit",
  "admin_debit",
];
const CREDIT_TYPES = ["credit_purchase", "membership_credits", "unlock_creator", "admin_grant", "admin_deduction", "credit_expiry"];
const SALE_STATUSES = ["pending", "approved", "paid", "rejected", "cancelled"];
/** Ledger entries that hand money back — shown in their own Refund column. */
const REFUND_TYPES = ["refund", "escrow_refund", "withdrawal_reversal", "brand_fee_hold_refund"];
const NO_MATCH = "00000000-0000-0000-0000-000000000000";
/** The "Users" dropdown: whose transactions to show, by account type. */
const USER_GROUPS: Record<string, { label: string; types: string[] }> = {
  creator: { label: "Creator", types: ["creator"] },
  brand: { label: "Brand / Agency", types: ["brand", "agency"] },
  sales: { label: "Sales", types: ["sales"] },
};
const SALE_TONE: Record<string, string> = { pending: "warning", approved: "info", paid: "success", rejected: "danger", cancelled: "neutral" };

// ---- chart buckets: the chart's grain follows the date range ----
type Grain = "hour" | "day" | "week" | "month";
interface Bucket {
  key: string;
  label: string;
}
const p2 = (n: number) => String(n).padStart(2, "0");
const dayKey = (d: Date) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
const mondayOf = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7));

/** Hours for a single day, days up to two weeks, weeks up to ~4 months, otherwise months. */
function bucketsFor(start: Date, end: Date, forced?: Grain): { grain: Grain; buckets: Bucket[]; keyOf: (iso: string) => string } {
  const days = (end.getTime() - start.getTime()) / 86_400_000;
  const grain: Grain = forced ?? (days <= 1.5 ? "hour" : days <= 14 ? "day" : days <= 120 ? "week" : "month");
  const keyOf = (iso: string) => {
    const d = new Date(iso);
    if (grain === "hour") return `${dayKey(d)} ${p2(d.getHours())}`;
    if (grain === "day") return dayKey(d);
    if (grain === "week") return dayKey(mondayOf(d));
    return `${d.getFullYear()}-${p2(d.getMonth() + 1)}`;
  };
  const buckets: Bucket[] = [];
  const short = (d: Date) => d.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
  if (grain === "hour") {
    const day = new Date(start.getFullYear(), start.getMonth(), start.getDate());
    for (let h = 0; h < 24; h++) {
      const d = new Date(day.getFullYear(), day.getMonth(), day.getDate(), h);
      buckets.push({ key: keyOf(d.toISOString()), label: d.toLocaleTimeString("en-US", { hour: "numeric" }) });
    }
  } else if (grain === "day") {
    for (let d = new Date(start.getFullYear(), start.getMonth(), start.getDate()); d <= end; d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1)) {
      buckets.push({ key: dayKey(d), label: short(d) });
    }
  } else if (grain === "week") {
    for (let d = mondayOf(start); d <= end; d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 7)) buckets.push({ key: dayKey(d), label: short(d) });
  } else {
    for (let d = new Date(start.getFullYear(), start.getMonth(), 1); d <= end; d = new Date(d.getFullYear(), d.getMonth() + 1, 1)) {
      buckets.push({ key: `${d.getFullYear()}-${p2(d.getMonth() + 1)}`, label: d.toLocaleDateString("en-GB", { month: "short", year: "2-digit" }) });
    }
  }
  return { grain, buckets, keyOf };
}

// Financial monitoring (§4.11/§4.18: "Monitor wallet transactions, payments,
// refunds, commissions, payouts … and overall platform revenue").
export default async function AdminTransactionsPage({ searchParams }: { searchParams: Promise<Search> }) {
  const { fmtAdmin, toAdmin, ADMIN_CURRENCY_CODE, moneyIcon } = await getAdminMoney();
  const params = await searchParams;
  const ledger: Ledger = params.ledger === "credits" ? "credits" : params.ledger === "sales" ? "sales" : "wallet";
  const page = pageFrom(params.page);
  const { fromIso, toIso } = dateRange(params.from, params.to);
  const q = sanitizeSearch(params.q);
  const group = params.role && params.role in USER_GROUPS ? USER_GROUPS[params.role] : null;
  const geo = await getLocationScope();
  const type = params.type && /^[a-z_]+$/.test(params.type) ? params.type : null;
  const direction = params.direction === "credit" || params.direction === "debit" ? params.direction : null;
  const saleStatus = params.status && SALE_STATUSES.includes(params.status) ? params.status : null;
  const supabase = await createClient();

  // Find one user's transactions: by search text (name, business, username,
  // mobile) or by an exact account (?user=<id>, linked from user pages).
  let userIds: string[] | null = null;
  const userParam = params.user && /^[0-9a-f-]{36}$/i.test(params.user) ? params.user : null;
  if (userParam) userIds = [userParam];
  else if (q) {
    const { data } = await supabase
      .from("profiles")
      .select("id")
      .or(`full_name.ilike.%${q}%,business_name.ilike.%${q}%,username.ilike.%${q}%,mobile.ilike.%${q}%`)
      .limit(500);
    userIds = (data ?? []).map((r) => r.id as string);
    if (userIds.length === 0) userIds = [NO_MATCH];
  }
  // A state / city picked in the top bar narrows to those people.
  userIds = intersectIds(userIds, geo.ids);

  type Filterable<T> = { eq: (c: string, v: string) => T; gte: (c: string, v: string) => T; lte: (c: string, v: string) => T; in: (c: string, v: string[]) => T };
  const within = <T extends Filterable<T>>(query: T, f: string | null = fromIso, t: string | null = toIso): T => {
    let out = query;
    if (f) out = out.gte("created_at", f);
    if (t) out = out.lte("created_at", t);
    return out;
  };
  /** Dates + whose transactions (search / account / account type) — the filters every total and chart follows. */
  const scoped = <T extends Filterable<T>>(query: T, ownerCol = "profile_id", joined = true, f: string | null = fromIso, t: string | null = toIso): T => {
    let out = within(query, f, t);
    if (userIds) out = out.in(ownerCol, userIds);
    if (group && joined) out = out.in("profiles.account_type", group.types);
    if (geo.country && joined) out = out.eq("profiles.country", geo.country);
    return out;
  };
  /** The totals below only need rows back, so they use this plain shape instead of the full query types. */
  interface PlainQuery extends PromiseLike<{ data: unknown[] | null }> {
    eq(c: string, v: string): PlainQuery;
    gte(c: string, v: string): PlainQuery;
    lte(c: string, v: string): PlainQuery;
    in(c: string, v: string[]): PlainQuery;
    limit(n: number): PlainQuery;
  }
  const totalsOf = (qb: unknown, ownerCol = "profile_id", joined = true, f: string | null = fromIso, t: string | null = toIso) => scoped(qb as PlainQuery, ownerCol, joined, f, t).limit(10000);
  /** Select list that also joins the owner's profile when filtering by account type. */
  const withOwner = (columns: string) => (group || geo.country ? `${columns}, profiles!inner(account_type, country)` : columns);

  // ---- the page of rows ----
  let rows: TxRow[] = [];
  let saleRows: SaleRow[] = [];
  let count = 0;
  if (ledger === "sales") {
    let sq = supabase
      .from("referral_sales")
      .select("id, sales_id, customer_name, item_label, sale_amount, commission_amount, status, created_at", { count: "exact" })
      .order("created_at", { ascending: false })
      .range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);
    if (saleStatus) sq = sq.eq("status", saleStatus);
    const res = await scoped(sq, "sales_id", false);
    saleRows = (res.data ?? []) as SaleRow[];
    count = res.count ?? 0;
  } else {
    const table = ledger === "wallet" ? "wallet_transactions" : "credit_transactions";
    const base =
      ledger === "wallet"
        ? "id, profile_id, type, description, amount, direction, created_at, collaboration_id, platform_fee"
        : "id, profile_id, type, description, amount, direction, created_at, price_inr";
    let tq = supabase
      .from(table)
      .select(withOwner(base), { count: "exact" })
      .order("created_at", { ascending: false })
      .range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);
    if (type) tq = tq.eq("type", type);
    if (direction) tq = tq.eq("direction", direction);
    const res = await scoped(tq);
    rows = (res.data ?? []) as unknown as TxRow[];
    count = res.count ?? 0;
  }

  // ---- totals for one period: follow the dates and the user filters (not Type / Direction, which describe the table) ----
  const fetchTotals = async (f: string | null, t: string | null) => {
    const [payouts, withdrawalFees, creditSales, memberships, refunds, salesCommission, paidOut, brandFees] = await Promise.all([
      totalsOf(supabase.from("wallet_transactions").select(withOwner("amount, platform_fee, created_at")).eq("type", "collaboration_payout"), "profile_id", true, f, t),
      totalsOf(supabase.from("wallet_transactions").select(withOwner("platform_fee, created_at")).eq("type", "withdrawal").gt("platform_fee", 0), "profile_id", true, f, t),
      totalsOf(supabase.from("credit_transactions").select(withOwner("price_inr, created_at")).eq("type", "credit_purchase"), "profile_id", true, f, t),
      totalsOf(supabase.from("membership_subscriptions").select(withOwner("price_inr, created_at")), "profile_id", true, f, t),
      totalsOf(supabase.from("wallet_transactions").select(withOwner("amount, created_at")).in("type", ["refund", "escrow_refund"]), "profile_id", true, f, t),
      totalsOf(supabase.from("referral_sales").select("commission_amount, created_at").in("status", ["approved", "paid"]), "sales_id", false, f, t),
      // Withdrawals are dated by when they were paid, and only creators make them.
      (() => {
        let w = supabase.from("withdrawal_requests").select(geo.country ? "amount, profiles!withdrawal_requests_creator_id_fkey!inner(country)" : "amount").eq("status", "paid");
        if (geo.country) w = w.eq("profiles.country", geo.country);
        if (f) w = w.gte("processed_at", f);
        if (t) w = w.lte("processed_at", t);
        if (userIds) w = w.in("creator_id", userIds);
        if (group && !group.types.includes("creator")) w = w.in("creator_id", [NO_MATCH]);
        return w.limit(10000);
      })(),
      totalsOf(supabase.from("wallet_transactions").select(withOwner("amount, type, created_at")).in("type", ["brand_platform_fee", "brand_fee_refund"]), "profile_id", true, f, t),
    ]);
    const sum = (list: unknown[] | null, key: string) => ((list ?? []) as unknown as Record<string, number | null>[]).reduce((n, r) => n + Number(r[key] ?? 0), 0);
    const brandFeeNet = ((brandFees.data ?? []) as unknown as { amount: number; type: string }[]).reduce((n, r) => n + (r.type === "brand_platform_fee" ? Number(r.amount) : -Number(r.amount)), 0);
    const out = {
      brandFee: brandFeeNet,
      commission: sum(payouts.data, "platform_fee"),
      withdrawalFee: sum(withdrawalFees.data, "platform_fee"),
      creditRevenue: sum(creditSales.data, "price_inr"),
      membershipRevenue: sum(memberships.data, "price_inr"),
      refundTotal: sum(refunds.data, "amount"),
      salesPaid: sum(salesCommission.data, "commission_amount"),
      withdrawalsPaid: sum(paidOut.data, "amount"),
      refundCount: (refunds.data ?? []).length,
      payoutVolume: sum(payouts.data, "amount"),
      rows: {
        commission: (payouts.data ?? []) as unknown as { created_at: string; platform_fee: number }[],
        withdrawalFee: (withdrawalFees.data ?? []) as unknown as { created_at: string; platform_fee: number }[],
        credit: (creditSales.data ?? []) as unknown as { created_at: string; price_inr: number }[],
        membership: (memberships.data ?? []) as unknown as { created_at: string; price_inr: number }[],
        refund: (refunds.data ?? []) as unknown as { created_at: string; amount: number }[],
      },
      earnings: 0,
    };
    out.earnings = out.commission + out.brandFee + out.withdrawalFee + out.creditRevenue + out.membershipRevenue;
    return out;
  };

  const cur = await fetchTotals(fromIso, toIso);
  const { commission, withdrawalFee, creditRevenue, membershipRevenue, refundTotal, salesPaid, withdrawalsPaid, earnings } = cur;

  // "vs previous period": the same length of time immediately before the chosen dates — only when a range is chosen.
  let prev: Awaited<ReturnType<typeof fetchTotals>> | null = null;
  if (fromIso) {
    const start = new Date(fromIso).getTime();
    const end = toIso ? new Date(toIso).getTime() : Date.now();
    prev = await fetchTotals(new Date(start - (end - start)).toISOString(), new Date(start - 1).toISOString());
  }
  const trendOf = (now: number, before: number | undefined) => {
    if (before === undefined) return null;
    if (before === 0) return now > 0 ? { up: true, label: "new" } : null;
    const pct = ((now - before) / before) * 100;
    return { up: pct >= 0, label: `${Math.abs(pct).toFixed(0)}%` };
  };

  // Quick stats: online checkouts (Stripe) in the period (service role — the table has no user policies).
  const adminDb = createAdminClient();
  const payWindow = <T extends { gte: (c: string, v: string) => T; lte: (c: string, v: string) => T }>(q: T): T => {
    let out = q;
    if (fromIso) out = out.gte("created_at", fromIso);
    if (toIso) out = out.lte("created_at", toIso);
    return out;
  };
  const [paidPayments, openPayments] = await Promise.all([
    payWindow(adminDb.from("razorpay_payments").select("id", { count: "exact", head: true }).eq("status", "paid")),
    payWindow(adminDb.from("razorpay_payments").select("id", { count: "exact", head: true }).eq("status", "created")),
  ]);

  // ---- chart: same filters as the table, grain follows the date range ----
  const now = new Date();
  const rangeStart = fromIso ? new Date(fromIso) : toIso ? new Date(new Date(toIso).getFullYear(), new Date(toIso).getMonth() - 5, 1) : new Date(now.getFullYear(), now.getMonth() - 5, 1);
  const rangeEnd = toIso ? new Date(toIso) : now;
  const forcedGrain = (params.grain === "day" || params.grain === "week" || params.grain === "month" ? params.grain : undefined) as Grain | undefined;
  const { grain, buckets, keyOf } = bucketsFor(rangeStart, rangeEnd, forcedGrain);
  const chartFrom = rangeStart.toISOString();

  let chartRows: { created_at: string; a: number; b: number }[] = [];
  if (ledger === "sales") {
    let cq = supabase.from("referral_sales").select("created_at, sale_amount, commission_amount").neq("status", "rejected").neq("status", "cancelled").gte("created_at", chartFrom);
    if (saleStatus) cq = cq.eq("status", saleStatus);
    const { data } = await scoped(cq, "sales_id", false).limit(20000);
    chartRows = ((data ?? []) as { created_at: string; sale_amount: number; commission_amount: number }[]).map((r) => ({ created_at: r.created_at, a: Number(r.sale_amount), b: Number(r.commission_amount) }));
  } else {
    const table = ledger === "wallet" ? "wallet_transactions" : "credit_transactions";
    let cq = supabase.from(table).select(withOwner("created_at, amount, direction")).gte("created_at", chartFrom);
    if (type) cq = cq.eq("type", type);
    if (direction) cq = cq.eq("direction", direction);
    const { data } = await scoped(cq).limit(20000);
    chartRows = ((data ?? []) as unknown as { created_at: string; amount: number; direction: string }[]).map((r) => ({
      created_at: r.created_at,
      a: r.direction === "credit" ? Number(r.amount) : 0,
      b: r.direction === "debit" ? Number(r.amount) : 0,
    }));
  }
  const byBucket = new Map<string, { a: number; b: number }>();
  for (const r of chartRows) {
    const k = keyOf(r.created_at);
    const e = byBucket.get(k) ?? { a: 0, b: 0 };
    e.a += r.a;
    e.b += r.b;
    byBucket.set(k, e);
  }
  const grainLabel = { hour: "by hour", day: "by day", week: "by week", month: "by month" }[grain];
  const money = ledger !== "credits";
  const chartData = buckets.map((b) => {
    const e = byBucket.get(b.key) ?? { a: 0, b: 0 };
    return { label: b.label, values: money ? [toAdmin(e.a), toAdmin(e.b)] : [e.a, e.b] };
  });
  const chartSeries =
    ledger === "wallet"
      ? [{ label: `Money in (${ADMIN_CURRENCY_CODE})`, color: "var(--adm-accent)" }, { label: `Money out (${ADMIN_CURRENCY_CODE})`, color: "#94a3b8" }]
      : ledger === "credits"
        ? [{ label: "Credits added", color: "var(--adm-accent)" }, { label: "Credits spent", color: "#94a3b8" }]
        : [{ label: `Sales (${ADMIN_CURRENCY_CODE})`, color: "var(--adm-accent)" }, { label: `Commission (${ADMIN_CURRENCY_CODE})`, color: "#94a3b8" }];
  const chartTitle = ledger === "wallet" ? "Money in vs out" : ledger === "credits" ? "Credits added vs spent" : "Sales vs commission";

  const people = await getProfilesMap([...rows.map((r) => r.profile_id), ...saleRows.map((r) => r.sales_id), ...(userParam ? [userParam] : [])]);
  const baseParams = { ledger, role: params.role, q: params.q, user: params.user, range: params.range, from: params.from, to: params.to, grain: params.grain };
  const tabHref = (l: Ledger) => `/admin/transactions?${new URLSearchParams({ ...stripEmpty(baseParams), ledger: l })}`;
  const grainHref = (g: Grain) => `/admin/transactions?${new URLSearchParams({ ...stripEmpty({ ...baseParams, type: params.type, direction: params.direction, status: params.status }), grain: g })}`;
  const compact = (n: number) => Math.round(n).toLocaleString("en-IN");
  const filtered = !!(fromIso || toIso || userIds || group || type || direction || saleStatus);
  /** Every filter that is set, so the date picker form can keep them when it reloads the page. */
  const keep = stripEmpty({ ledger, role: params.role, q: params.q, user: userParam ?? undefined, type: params.type, direction: params.direction, status: params.status, grain: params.grain });

  // One value per chart bucket, for the little trend lines on the cards.
  const bucketSeries = <R extends { created_at: string }>(list: R[], valueOf: (r: R) => number) => {
    const m = new Map<string, number>();
    for (const r of list) m.set(keyOf(r.created_at), (m.get(keyOf(r.created_at)) ?? 0) + valueOf(r));
    return buckets.map((b) => toAdmin(m.get(b.key) ?? 0));
  };
  const commissionSeries = bucketSeries(cur.rows.commission, (r) => Number(r.platform_fee));
  const feeSeries = bucketSeries(cur.rows.withdrawalFee, (r) => Number(r.platform_fee));
  const creditSeries = bucketSeries(cur.rows.credit, (r) => Number(r.price_inr));
  const membershipSeries = bucketSeries(cur.rows.membership, (r) => Number(r.price_inr));
  const refundSeries = bucketSeries(cur.rows.refund, (r) => Number(r.amount));
  const earningsSeries = buckets.map((_, i) => commissionSeries[i] + feeSeries[i] + creditSeries[i] + membershipSeries[i]);

  const kpis: { label: string; value: string; note: string; icon: IconName; tone: string; series: number[]; trend: { up: boolean; label: string } | null }[] = [
    { label: "Platform Earnings", value: fmtAdmin(earnings), note: "Commission + fees + sales", icon: "wallet", tone: "gold", series: earningsSeries, trend: trendOf(earnings, prev?.earnings) },
    { label: "Commission", value: fmtAdmin(commission), note: `On ${fmtAdmin(cur.payoutVolume)} paid out`, icon: "target", tone: "violet", series: commissionSeries, trend: trendOf(commission, prev?.commission) },
    { label: "Withdrawal Fees", value: fmtAdmin(withdrawalFee), note: "Taken when a withdrawal is approved", icon: moneyIcon, tone: "green", series: feeSeries, trend: trendOf(withdrawalFee, prev?.withdrawalFee) },
    { label: "Refunds Issued", value: fmtAdmin(refundTotal), note: "Returned to brands", icon: "refresh", tone: "blue", series: refundSeries, trend: trendOf(refundTotal, prev?.refundTotal) },
  ];

  const donutSegments = [
    { label: "Commission", value: Math.round(toAdmin(commission)), color: "#d9a856" },
    { label: "Withdrawal fees", value: Math.round(toAdmin(withdrawalFee)), color: "#b9bbc0" },
    { label: "Credit sales", value: Math.round(toAdmin(creditRevenue)), color: "#8e9096" },
    { label: "Memberships", value: Math.round(toAdmin(membershipRevenue)), color: "#5d5f66" },
  ];
  const earningsTrend = trendOf(earnings, prev?.earnings);
  const rangeLabel = (() => {
    const f = (d: Date) => d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
    return fromIso || toIso ? `${fromIso ? f(new Date(fromIso)) : "Start"} – ${toIso ? f(new Date(toIso)) : f(new Date())}` : "All time";
  })();

  const exportButton =
    ledger === "sales" ? (
      <ExportCsvButton
        filename="brandgills-sales-transactions.csv"
        headers={["Date", "Sales member", "Customer", "Item", `Sale (${ADMIN_CURRENCY_CODE})`, `Commission (${ADMIN_CURRENCY_CODE})`, "Status"]}
        rows={saleRows.map((r) => [fmtDateTime(r.created_at), displayName(people.get(r.sales_id)), r.customer_name ?? "", r.item_label, toAdmin(r.sale_amount), toAdmin(r.commission_amount), r.status])}
      />
    ) : (
      <ExportCsvButton
        filename={`brandgills-${ledger}-ledger.csv`}
        headers={["Date", "Account", "Type", "Description", "Direction", ledger === "wallet" ? `Amount (${ADMIN_CURRENCY_CODE})` : "Credits", ...(ledger === "wallet" ? [`Refund (${ADMIN_CURRENCY_CODE})`] : []), `${ledger === "wallet" ? "Platform fee" : "Price"} (${ADMIN_CURRENCY_CODE})`]}
        rows={rows.map((r) => [
          fmtDateTime(r.created_at),
          displayName(people.get(r.profile_id)),
          humanize(r.type),
          r.description,
          r.direction,
          ledger === "wallet" ? toAdmin(r.amount) : Number(r.amount),
          ...(ledger === "wallet" ? [REFUND_TYPES.includes(r.type) ? toAdmin(r.amount) : ""] : []),
          toAdmin(ledger === "wallet" ? r.platform_fee : r.price_inr),
        ])}
      />
    );

  const accountCell = (id: string) => (
    <PersonCell href={`/admin/users/${id}`} name={displayName(people.get(id))} avatarUrl={people.get(id)?.avatar_url} />
  );
  const completed = <StatusBadge tone="success">Completed</StatusBadge>;

  return (
    <div className="ta">
      <header className="ta-head">
        <span className="ta-head-ic">
          <Icon name="wallet" size={26} />
        </span>
        <div className="ta-head-text">
          <h1>Transactions &amp; Revenue</h1>
          <p>Track all financial activities, earnings and platform revenue in real-time.</p>
        </div>
        <form method="get" action="/admin/transactions" className="ta-head-tools">
          {Object.entries(keep).map(([k, v]) => (
            <input key={k} type="hidden" name={k} value={v} />
          ))}
          <DateRangeFilter key={`${params.from ?? ""}|${params.to ?? ""}|${params.range ?? ""}`} from={params.from} to={params.to} range={params.range} />
          {exportButton}
        </form>
      </header>

      {userParam && (
        <div className="alert-banner mb-16">
          <span>
            Showing only transactions for <b>{displayName(people.get(userParam))}</b>.
          </span>{" "}
          <Link className="link" href={`/admin/transactions?ledger=${ledger}`}>
            Show everyone
          </Link>
        </div>
      )}

      {/* Filters sit above the numbers: everything below follows them. */}
      <div className="table-wrap mb-16">
        <FilterBar
          basePath="/admin/transactions"
          values={params}
          hidden={{ ledger, ...stripEmpty({ user: userParam ?? undefined, from: params.from, to: params.to, range: params.range, grain: params.grain }) }}
          search={{ placeholder: ledger === "sales" ? "Find a sales member" : "Find a user — name, business, username or mobile" }}
          selects={
            ledger === "sales"
              ? [{ name: "status", label: "Status", options: SALE_STATUSES.map((s) => ({ value: s, label: humanize(s) })) }]
              : [
                  { name: "role", label: "Users", options: Object.entries(USER_GROUPS).map(([value, g]) => ({ value, label: g.label })) },
                  { name: "type", label: "Type", options: (ledger === "wallet" ? WALLET_TYPES : CREDIT_TYPES).map((t) => ({ value: t, label: humanize(t) })) },
                  {
                    name: "direction",
                    label: "Direction",
                    options: [
                      { value: "credit", label: "Money in (credit)" },
                      { value: "debit", label: "Money out (debit)" },
                    ],
                  },
                ]
          }
        />
      </div>

      <div className="ta-kpis">
        {kpis.map((k, i) => (
          <div className={`ta-kpi tone-${k.tone}`} key={k.label}>
            <div className="ta-kpi-top">
              <span className="ta-kpi-ic">
                <Icon name={k.icon} size={22} />
              </span>
              <small>{k.label}</small>
            </div>
            <div className="ta-kpi-mid">
              <b>{k.value}</b>
              {k.trend && (
                <span className={`ta-trend ${k.trend.up ? "up" : "down"}`}>
                  <Icon name={k.trend.up ? "trendUp" : "trendDown"} size={11} /> {k.trend.label}
                  <em>vs previous period</em>
                </span>
              )}
            </div>
            <div className="ta-kpi-foot">
              <span>{k.note}</span>
              <Sparkline values={k.series} id={`ta${i}`} />
            </div>
          </div>
        ))}
      </div>

      <div className="ta-row ta-row-charts">
        <section className="ta-card">
          <div className="ta-card-head">
            <h3>
              {chartTitle}
              <small>{rangeLabel}</small>
            </h3>
            <div className="ta-grains" role="group" aria-label="Group by">
              {(["day", "week", "month"] as const).map((g) => (
                <Link key={g} href={grainHref(g)} className={grain === g ? "active" : ""}>
                  {g === "day" ? "Daily" : g === "week" ? "Weekly" : "Monthly"}
                </Link>
              ))}
            </div>
          </div>
          <BarChart label={`${chartTitle} ${grainLabel}`} data={chartData} series={chartSeries} format={money ? compact : undefined} />
        </section>

        <section className="ta-card">
          <h3>Where platform earnings come from</h3>
          <Donut centerLabel={ADMIN_CURRENCY_CODE} segments={donutSegments} />
        </section>

        <section className="ta-card ta-highlight">
          <span className="ta-highlight-ic">
            <Icon name="wallet" size={22} />
          </span>
          <small>Total Platform Earnings</small>
          <b>{fmtAdmin(earnings)}</b>
          {earningsTrend && (
            <span className={`ta-trend ${earningsTrend.up ? "up" : "down"}`}>
              <Icon name={earningsTrend.up ? "trendUp" : "trendDown"} size={11} /> {earningsTrend.label}
              <em>vs previous period</em>
            </span>
          )}
          <a href="#ta-overview" className="ta-highlight-btn">
            View Details <Icon name="arrowRight" size={14} />
          </a>
        </section>
      </div>

      <div className="ta-row ta-row-overview">
        <section className="ta-card" id="ta-overview">
          <div className="ta-card-head">
            <h3>
              Financial overview
              <small>{filtered ? "For the selected filters" : "All time"}</small>
            </h3>
          </div>
          <div className="ta-overview">
            <div>
              <div className="ta-sub">Earnings</div>
              <OverviewRow fmt={fmtAdmin} icon="target" label="Commission on creator payouts" value={commission} />
              <OverviewRow fmt={fmtAdmin} icon="target" label="Fee charged to brands" value={cur.brandFee} />
              <OverviewRow fmt={fmtAdmin} icon={moneyIcon} label="Withdrawal fees" value={withdrawalFee} />
              <OverviewRow fmt={fmtAdmin} icon="ai" label="Credit sales" value={creditRevenue} />
              <OverviewRow fmt={fmtAdmin} icon="loyalty" label="Membership sales" value={membershipRevenue} />
              <OverviewRow fmt={fmtAdmin} icon="wallet" label="Total earnings" value={earnings} strong />
            </div>
            <div>
              <div className="ta-sub">Expenses and money moved</div>
              <OverviewRow fmt={fmtAdmin} icon="sales" label="Sales team commissions (approved / paid)" value={-salesPaid} />
              <OverviewRow fmt={fmtAdmin} icon="trendUp" label="Net platform earnings" value={earnings - salesPaid} strong />
              <OverviewRow fmt={fmtAdmin} icon="refresh" label="Refunds returned to brands" value={-refundTotal} muted />
              <OverviewRow fmt={fmtAdmin} icon="upload" label="Withdrawals paid to creators (before fees)" value={-withdrawalsPaid} muted />
              <div className="text-xs text-muted mt-8">Refunds and withdrawals are customers&apos; own money going back out, so they are not deducted from earnings.</div>
            </div>
          </div>
          <div className="text-xs text-muted mt-8">The totals follow the date and user filters. The chart also follows Type and Direction, like the table.</div>
        </section>

        <section className="ta-card">
          <h3>Quick Stats</h3>
          <div className="ta-stats">
            <div className="tone-gold">
              <span>
                <Icon name="list" size={18} />
              </span>
              <b>{count.toLocaleString("en-IN")}</b>
              <small>Total Transactions</small>
            </div>
            <div className="tone-green">
              <span>
                <Icon name="checkCircle" size={18} />
              </span>
              <b>{(paidPayments.count ?? 0).toLocaleString("en-IN")}</b>
              <small>Successful Payments</small>
            </div>
            <div className="tone-violet">
              <span>
                <Icon name="refresh" size={18} />
              </span>
              <b>{cur.refundCount.toLocaleString("en-IN")}</b>
              <small>Refunds</small>
            </div>
            <div className="tone-blue">
              <span>
                <Icon name="clock" size={18} />
              </span>
              <b>{(openPayments.count ?? 0).toLocaleString("en-IN")}</b>
              <small>Unfinished Payments</small>
            </div>
          </div>
        </section>
      </div>

      <section className="ta-card ta-table">
        <div className="ta-card-head ta-table-head">
          <h3>
            Recent Transactions
            <small>Latest platform transactions and payouts</small>
          </h3>
          <div className="ta-ledger-tabs" role="tablist">
            <Link href={tabHref("wallet")} className={ledger === "wallet" ? "active" : ""} role="tab" aria-selected={ledger === "wallet"}>
              Wallet ledger
            </Link>
            <Link href={tabHref("credits")} className={ledger === "credits" ? "active" : ""} role="tab" aria-selected={ledger === "credits"}>
              Credit ledger
            </Link>
            <Link href={tabHref("sales")} className={ledger === "sales" ? "active" : ""} role="tab" aria-selected={ledger === "sales"}>
              Sales transactions
            </Link>
          </div>
        </div>
        {ledger === "sales" ? (
          <DataTable<SaleRow>
            rows={saleRows}
            emptyTitle="No sales transactions found"
            columns={[
              { label: "Date & time", render: (r) => <DateCell value={r.created_at} />, nowrap: true },
              { label: "Sales member", render: (r) => accountCell(r.sales_id) },
              { label: "Customer", render: (r) => r.customer_name || "—" },
              { label: "Item", render: (r) => r.item_label },
              { label: "Sale", render: (r) => fmtAdmin(Number(r.sale_amount)), align: "right" as const, nowrap: true },
              { label: "Commission", render: (r) => fmtAdmin(Number(r.commission_amount)), align: "right" as const, nowrap: true },
              { label: "Status", render: (r) => <StatusBadge tone={SALE_TONE[r.status] ?? "neutral"}>{humanize(r.status)}</StatusBadge> },
            ]}
          />
        ) : (
          <DataTable<TxRow>
            rows={rows}
            emptyTitle="No transactions found"
            columns={[
              { label: "Date & time", render: (r) => <DateCell value={r.created_at} />, nowrap: true },
              { label: "Account", render: (r) => accountCell(r.profile_id) },
              { label: "Type", render: (r) => humanize(r.type) },
              {
                label: "Description",
                render: (r) =>
                  r.collaboration_id ? (
                    <Link className="link" href={`/admin/collaborations/${r.collaboration_id}`}>
                      {r.description}
                    </Link>
                  ) : (
                    r.description
                  ),
              },
              {
                label: ledger === "wallet" ? "Amount" : "Credits",
                render: (r) => (
                  <span className={r.direction === "credit" ? "admin-amount-in" : "admin-amount-out"}>
                    {r.direction === "credit" ? "+" : "−"}
                    {ledger === "wallet" ? fmtAdmin(Number(r.amount)) : r.amount}
                  </span>
                ),
              },
              ...(ledger === "wallet"
                ? [
                    { label: "Refund", render: (r: TxRow) => (REFUND_TYPES.includes(r.type) ? <span className="admin-amount-in">{fmtAdmin(Number(r.amount))}</span> : <span className="text-muted">—</span>), align: "right" as const, nowrap: true },
                    { label: "Fee", render: (r: TxRow) => (r.platform_fee != null && Number(r.platform_fee) > 0 ? fmtAdmin(Number(r.platform_fee)) : "—"), align: "right" as const, nowrap: true },
                  ]
                : [{ label: "Price", render: (r: TxRow) => (r.price_inr != null ? fmtAdmin(Number(r.price_inr)) : "—") }]),
              { label: "Status", render: () => completed },
            ]}
          />
        )}
        <Pagination basePath="/admin/transactions" values={{ ...params, ledger }} page={page} pageSize={PAGE_SIZE} total={count} />
      </section>
    </div>
  );
}

function OverviewRow({ fmt, icon, label, value, strong, muted }: { fmt: (inr: number) => string; icon: IconName; label: string; value: number; strong?: boolean; muted?: boolean }) {
  return (
    <div className={`ta-ov-row${strong ? " strong" : ""}${muted ? " muted" : ""}`}>
      <span className="ta-ov-ic">
        <Icon name={icon} size={14} />
      </span>
      <span className="ta-ov-label">{label}</span>
      <b>{value < 0 ? `− ${fmt(-value)}` : fmt(value)}</b>
    </div>
  );
}

function stripEmpty(obj: Record<string, string | undefined>): Record<string, string> {
  return Object.fromEntries(Object.entries(obj).filter((e): e is [string, string] => !!e[1]));
}
