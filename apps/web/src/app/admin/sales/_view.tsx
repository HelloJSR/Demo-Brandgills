import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/ui/PageHeader";
import { DataTable } from "@/components/ui/DataTable";
import { ExportCsvButton } from "@/components/ui/ExportCsvButton";
import { ActionForm } from "@/components/admin/ActionForm";
import { FilterBar, Pagination, SectionCard, StatusBadge } from "@/components/admin/AdminUi";
import { PAGE_SIZE, dateRange, displayName, getAuthInfoMap, getPhotosMap, getProfilesMap, humanize, pageFrom, sanitizeSearch } from "@/lib/admin/data";
import { Icon } from "@/components/icons/Icon";
import { TeamTreeChart, type TreeNode, type TreeSale } from "@/components/admin/TeamTreeChart";
import { countryName } from "@/lib/geo-regions";
import { CopyLinkButton } from "@/components/ui/CopyLinkButton";
import { SalesStatusToggle } from "@/components/admin/SalesStatusToggle";
import { DrawerRow, DetailList, DetailSection } from "@/components/ui/DrawerRow";
import { getPlatformSettings } from "@/lib/platform-settings";
import { fmtDate } from "@/lib/format";
import { REFERRAL_STATUSES, businessTypeOf, isTeamSale, saleKindLabel, type FranchiseKind, type ReferralSale } from "@brandgills/shared";
import { franchiseTitle, listFranchisePartners } from "@/lib/franchise";
import { expireOnsiteClient, resendSalesInvite, setReferralStatus } from "./actions";
import { getAdminMoney } from "@/lib/admin/money";
import { runSalesAutoDeactivate } from "@/lib/sales-auto-deactivate";
import { getLocationScope } from "@/lib/admin/location";
import { idsInScope } from "@/lib/admin/geo-scope";

export type Search = {
  tab?: string;
  status?: string;
  /** Referral Sales: where the sale happened (onsite / platform). */
  src?: string;
  sales?: string;
  q?: string;
  from?: string;
  to?: string;
  range?: string;
  page?: string;
  add?: string;
  added?: string;
  // Team Members filters
  mstatus?: string;
  mlevel?: string;
  mteam?: string;
  mdue?: string;
  msales?: string;
};

/** A sale's reference number: RS- plus the year-month and the first letters of its id (e.g. RS-2610-4F9A2C). */
const saleRef = (s: { id: string; created_at: string }) => `RS-${s.created_at.slice(2, 4)}${s.created_at.slice(5, 7)}-${s.id.replace(/-/g, "").slice(0, 6).toUpperCase()}`;

// Team Members is the default view; the tree and the sales ledger are the
// other tabs. Every form (add member, edit member, record a sale, commission
// rules) opens on its own page.
const SALES_TABS = [
  { id: "team", label: "Team Members" },
  { id: "tree", label: "Team Tree" },
  { id: "sales", label: "Referral Sales" },
] as const;
export type SalesTab = (typeof SALES_TABS)[number]["id"];

const REFERRAL_TONE: Record<string, string> = { pending: "warning", approved: "info", paid: "success", rejected: "danger", cancelled: "neutral" };

interface MemberRow {
  id: string;
  full_name: string | null;
  business_name: string | null;
  username: string | null;
  status: string;
  referral_code: string | null;
  sales_commission_pct: number | null;
  /** Sponsor (upline) for a sales member. */
  referred_by: string | null;
  mobile: string | null;
  created_at: string;
  payout_method: string | null;
  payout_upi_id: string | null;
  payout_bank_account: string | null;
  payout_bank_ifsc: string | null;
  payout_bank_holder_name: string | null;
  avatar_url?: string | null;
  metadata?: Record<string, unknown> | null;
  payout_iban?: string | null;
  payout_swift?: string | null;
  payout_bank_name?: string | null;
  country?: string | null;
}

export async function SalesAdminView({ tab, params }: { tab: SalesTab; params: Search }) {
  // Members whose "no new sale for N days" ran out are switched off before the list loads.
  await runSalesAutoDeactivate().catch(() => []);
  const { fmtAdmin, toAdmin, ADMIN_CURRENCY_CODE } = await getAdminMoney();
  const page = pageFrom(params.page);
  const supabase = await createClient();
  const monthStart = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), 1)).toISOString().slice(0, 10);

  let salesQuery = supabase
    .from("referral_sales")
    .select("*", { count: "exact" })
    .order("created_at", { ascending: false })
    .range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);
  if (params.status && (REFERRAL_STATUSES as readonly string[]).includes(params.status)) salesQuery = salesQuery.eq("status", params.status);
  if (params.sales && /^[0-9a-f-]{36}$/i.test(params.sales)) salesQuery = salesQuery.eq("sales_id", params.sales);
  if (params.src === "onsite" || params.src === "platform") salesQuery = salesQuery.eq("source", params.src);
  // Search: the member's name, the customer, or the item sold.
  const q = sanitizeSearch(params.q);
  if (q) {
    const { data: matched } = await supabase
      .from("profiles")
      .select("id")
      .or(`full_name.ilike.%${q}%,business_name.ilike.%${q}%,username.ilike.%${q}%,referral_code.ilike.%${q}%`)
      .limit(200);
    const ids = (matched ?? []).map((r) => r.id as string);
    const parts = [`item_label.ilike.%${q}%`, `customer_name.ilike.%${q}%`];
    if (ids.length) parts.push(`sales_id.in.(${ids.join(",")})`, `customer_id.in.(${ids.join(",")})`);
    salesQuery = salesQuery.or(parts.join(","));
  }
  const { fromIso, toIso } = dateRange(params.from, params.to);
  if (fromIso) salesQuery = salesQuery.gte("created_at", fromIso);
  if (toIso) salesQuery = salesQuery.lte("created_at", toIso);
  // The top-bar location: a sale belongs to its customer's place, a member to their own place or to where they sold.
  const placeIds = await idsInScope(await getLocationScope());
  const inPlace = placeIds ? new Set(placeIds) : null;
  // On-site sales have no BrandGills customer account (customer_id is empty), so a place picked in
  // the top bar must not hide them: they stay listed for the admin to review.
  if (placeIds) salesQuery = salesQuery.or(`customer_id.in.(${placeIds.join(",")}),customer_id.is.null`);

  const [settings, { data: members }, { data: allSales }, { data: referred }, { data: targets }, { data: sales, count }, franchise] = await Promise.all([
    getPlatformSettings(),
    supabase.from("profiles").select("*").eq("account_type", "sales").order("created_at"),
    supabase.from("referral_sales").select("*").limit(10000),
    // Customers (creators/brands) who signed up through a member's link.
    supabase.from("profiles").select("id, referred_by").not("referred_by", "is", null).neq("account_type", "sales").limit(10000),
    supabase.from("sales_targets").select("sales_id, target_amount").eq("period_start", monthStart),
    salesQuery,
    listFranchisePartners(),
  ]);
  const franchiseOf = new Map(franchise.rows.map((p) => [p.profile_id, p]));

  const placeSales = ((allSales ?? []) as { sales_id: string; customer_id: string | null }[]).filter((s) => !inPlace || (!!s.customer_id && inPlace.has(s.customer_id)));
  const soldHere = new Set(placeSales.map((s) => s.sales_id));
  const memberRows = ((members ?? []) as MemberRow[]).filter((m) => !inPlace || inPlace.has(m.id) || soldHere.has(m.id));
  const authInfo = await getAuthInfoMap(memberRows.map((m) => m.id));
  const saleStats = placeSales as unknown as { sales_id: string; status: string; sale_amount: number; commission_amount: number; level: number; franchise_kind?: FranchiseKind | null; created_at: string }[];
  const memberById = new Map(memberRows.map((m) => [m.id, m]));
  const childrenOf = memberRows.reduce<Map<string | null, MemberRow[]>>((acc, m) => {
    const parent = m.referred_by && memberById.has(m.referred_by) ? m.referred_by : null;
    acc.set(parent, [...(acc.get(parent) ?? []), m]);
    return acc;
  }, new Map());
  const teamSize = (id: string): number => (childrenOf.get(id) ?? []).reduce((s, c) => s + 1 + teamSize(c.id), 0);
  const referredCount = ((referred ?? []) as { id: string; referred_by: string }[]).filter((r) => !inPlace || inPlace.has(r.id)).reduce<Record<string, number>>((acc, r) => {
    acc[r.referred_by] = (acc[r.referred_by] ?? 0) + 1;
    return acc;
  }, {});
  const targetBy = new Map(((targets ?? []) as { sales_id: string; target_amount: number }[]).map((t) => [t.sales_id, Number(t.target_amount)]));
  const saleRows = (sales ?? []) as ReferralSale[];
  const people = await getProfilesMap(saleRows.flatMap((s) => [s.sales_id, s.customer_id, s.earned_from_id]));

  const confirmed = saleStats.filter((s) => s.level === 0 && ["pending", "approved", "paid"].includes(s.status));
  const pendingCount = saleStats.filter((s) => s.status === "pending").length;
  const sumBy = (list: typeof saleStats, key: "sale_amount" | "commission_amount") => list.reduce((s, r) => s + Number(r[key]), 0);
  const perMember = (id: string) => {
    const mine = saleStats.filter((s) => s.sales_id === id);
    const ownSales = mine.filter((s) => s.level === 0 && ["pending", "approved", "paid"].includes(s.status));
    const monthSales = ownSales.filter((s) => s.created_at >= monthStart);
    return {
      sales: ownSales.length,
      pending: sumBy(mine.filter((s) => s.status === "pending" || s.status === "approved"), "commission_amount"),
      paid: sumBy(mine.filter((s) => s.status === "paid"), "commission_amount"),
      teamEarned: sumBy(mine.filter((s) => isTeamSale(s) && ["pending", "approved", "paid"].includes(s.status)), "commission_amount"),
      franchiseEarned: sumBy(mine.filter((s) => !!s.franchise_kind && ["pending", "approved", "paid"].includes(s.status)), "commission_amount"),
      monthRevenue: sumBy(monthSales, "sale_amount"),
    };
  };

  // Team Members filters: search, status, place in the tree, team, money due, sales; joined between the dates.
  const mq = tab === "team" ? (params.q ?? "").trim().toLowerCase() : "";
  const joinedFrom = tab === "team" ? fromIso : null;
  const joinedTo = tab === "team" ? toIso : null;
  const shownMembers = memberRows.filter((m) => {
    const auth = authInfo.get(m.id);
    if (mq && !`${displayName(m)} ${m.username ?? ""} ${m.referral_code ?? ""} ${auth?.email ?? ""} ${m.mobile ?? ""}`.toLowerCase().includes(mq)) return false;
    if (params.mstatus === "active" && m.status !== "active") return false;
    if (params.mstatus === "inactive" && m.status === "active") return false;
    if (params.mstatus === "invite" && !(auth && !auth.confirmed)) return false;
    const hasSponsor = !!m.referred_by && memberById.has(m.referred_by);
    if (params.mlevel === "top" && hasSponsor) return false;
    if (params.mlevel === "under" && !hasSponsor) return false;
    const size = teamSize(m.id);
    if (params.mteam === "yes" && size === 0) return false;
    if (params.mteam === "no" && size > 0) return false;
    const st = perMember(m.id);
    if (params.mdue === "due" && st.pending <= 0) return false;
    if (params.mdue === "none" && st.pending > 0) return false;
    if (params.msales === "yes" && st.sales === 0) return false;
    if (params.msales === "no" && st.sales > 0) return false;
    if (joinedFrom && m.created_at < joinedFrom) return false;
    if (joinedTo && m.created_at > joinedTo) return false;
    return true;
  });

  // The Team Tree: every member with their photo and numbers, sponsors above their team —
  // plus each member's own sales (customer, item, region) for the hover summary and the
  // details panel.
  type TreeSaleRow = { id: string; sales_id: string; customer_id: string | null; customer_name: string | null; source: string; item_label: string; sale_amount: number; status: TreeSale["status"]; created_at: string };
  type CustomerRow = { id: string; account_type: string; country: string | null; metadata: Record<string, unknown> | null; full_name: string | null; business_name: string | null; username: string | null };
  const [photos, treeSales] = tab === "tree"
    ? await Promise.all([
        getPhotosMap(memberRows.map((m) => m.id)),
        supabase
          .from("referral_sales")
          .select("id, sales_id, customer_id, customer_name, source, item_label, sale_amount, status, created_at")
          .eq("level", 0)
          .in("status", ["pending", "approved", "paid"])
          .order("created_at", { ascending: false })
          .limit(5000)
          .then((r) => (r.data ?? []) as TreeSaleRow[]),
      ])
    : [new Map<string, string>(), [] as TreeSaleRow[]];
  const customerIds = Array.from(new Set(treeSales.map((t) => t.customer_id).filter((id): id is string => !!id)));
  const customers = new Map<string, CustomerRow>();
  for (let i = 0; i < customerIds.length; i += 300) {
    const { data } = await supabase.from("profiles").select("id, account_type, country, metadata, full_name, business_name, username").in("id", customerIds.slice(i, i + 300));
    for (const c of (data ?? []) as CustomerRow[]) customers.set(c.id, c);
  }
  const salesBySeller = treeSales.reduce<Map<string, TreeSaleRow[]>>((acc, t) => acc.set(t.sales_id, [...(acc.get(t.sales_id) ?? []), t]), new Map());
  const compact = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 });
  const shortMoney = (inr: number) => `${ADMIN_CURRENCY_CODE} ${compact.format(toAdmin(inr))}`;
  const statsOf = (list: TreeSaleRow[]) => {
    const paid = list.filter((t) => t.status === "paid");
    const sum = (l: TreeSaleRow[]) => l.reduce((a, t) => a + Number(t.sale_amount), 0);
    return { count: list.length, paidCount: paid.length, revenue: fmtAdmin(sum(list)), paidRevenue: fmtAdmin(sum(paid)) };
  };
  const placeOf = (country: string | null | undefined, meta: Record<string, unknown> | null | undefined) => {
    const m = (meta ?? {}) as { city?: string; state?: string };
    return { city: m.city || m.state || (country ? countryName(country) : null), full: [m.city || m.state, country ? countryName(country) : null].filter(Boolean).join(", ") || null };
  };
  const toTreeSale = (t: TreeSaleRow): TreeSale => {
    const c = t.customer_id ? customers.get(t.customer_id) : undefined;
    const type = !c ? (t.source === "onsite" ? "On-site" : "Customer") : c.account_type === "creator" ? "Creator" : c.account_type === "agency" || businessTypeOf(c.metadata) === "agency" ? "Agency" : "Brand";
    return {
      ref: saleRef(t),
      customer: t.customer_name || (c ? displayName(c) : "Customer"),
      customerType: type,
      item: t.item_label,
      amount: fmtAdmin(Number(t.sale_amount)),
      status: t.status,
      date: t.created_at,
      region: c ? placeOf(c.country, c.metadata).full : null,
      thisMonth: t.created_at >= monthStart,
    };
  };
  const toNode = (m: MemberRow, depth: number): TreeNode => {
    const stats = perMember(m.id);
    const target = targetBy.get(m.id) ?? 0;
    const own = salesBySeller.get(m.id) ?? [];
    const regionCount = own.reduce<Map<string, number>>((acc, t) => {
      const c = t.customer_id ? customers.get(t.customer_id) : undefined;
      const city = c ? placeOf(c.country, c.metadata).city : null;
      return city ? acc.set(city, (acc.get(city) ?? 0) + 1) : acc;
    }, new Map());
    const everything = saleStats.filter((r) => r.sales_id === m.id && ["pending", "approved", "paid"].includes(r.status));
    return {
      id: m.id,
      name: displayName(m),
      code: m.referral_code,
      photo: photos.get(m.id) ?? null,
      place: placeOf(m.country, m.metadata).full,
      joined: m.created_at,
      sales: stats.sales,
      revenueShort: shortMoney(own.reduce((a, t) => a + Number(t.sale_amount), 0)),
      all: statsOf(own),
      month: statsOf(own.filter((t) => t.created_at >= monthStart)),
      commission: fmtAdmin(sumBy(everything, "commission_amount")),
      teamEarned: stats.teamEarned > 0 ? fmtAdmin(stats.teamEarned) : "",
      target: target > 0 ? fmtAdmin(target) : null,
      monthPct: target > 0 ? Math.round((stats.monthRevenue / target) * 100) : null,
      salesList: own.slice(0, 50).map(toTreeSale),
      regions: Array.from(regionCount, ([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count),
      children: depth < 12 ? (childrenOf.get(m.id) ?? []).map((c) => toNode(c, depth + 1)) : [],
    };
  };
  const treeRoots = tab === "tree" ? (childrenOf.get(null) ?? []).map((m) => toNode(m, 0)) : [];

  return (
    <div>
      <PageHeader
        title="Sales Team & Referrals"
        actions={
          <>
            <Link href="/admin/sales/settings" className="btn btn-secondary">
              <Icon name="settings" size={15} /> Commission rules
            </Link>
            <Link href="/admin/sales/record" className="btn btn-secondary">
              <Icon name="plus" size={15} /> Record a sale
            </Link>
            <Link href="/admin/sales/new" className="btn btn-gold">
              <Icon name="plus" size={15} /> Add team member
            </Link>
          </>
        }
      />
      {params.added === "2" && (
        <div className="alert-banner mb-16 admin-success-banner">
          <Icon name="checkCircle" size={15} />
          <span>Team member added with the temporary password you set — they can sign in right away and change it from Profile &amp; Payouts.</span>
        </div>
      )}
      {params.added === "3" && (
        <div className="alert-banner mb-16">
          <Icon name="info" size={15} />
          <span>Team member added, but the invite e-mail couldn&apos;t be sent. Check the e-mail connection under Integrations, then use Resend invite on their row.</span>
        </div>
      )}
      {params.added === "1" && (
        <div className="alert-banner mb-16 admin-success-banner">
          <Icon name="checkCircle" size={15} />
          <span>Team member added. They&apos;ve been e-mailed an invite to set their password — their referral code is ready below.</span>
        </div>
      )}
      <div className="adm-kpis sm-kpis">
        {[
          { label: "Sales team", value: String(memberRows.length), note: `${Object.values(referredCount).reduce((a, b) => a + b, 0)} referred sign-ups`, icon: "users" as const },
          { label: "Referral revenue", value: fmtAdmin(sumBy(confirmed, "sale_amount")), note: `${confirmed.length} confirmed sale${confirmed.length === 1 ? "" : "s"}`, icon: "trendUp" as const },
          {
            label: "Commission due",
            value: fmtAdmin(sumBy(saleStats.filter((s) => s.status === "pending" || s.status === "approved"), "commission_amount")),
            note: `${pendingCount} awaiting approval`,
            icon: "clock" as const,
          },
          {
            label: "Commission paid",
            value: fmtAdmin(sumBy(saleStats.filter((s) => s.status === "paid"), "commission_amount")),
            note: `${saleStats.filter((s) => s.status === "paid").length} payouts recorded`,
            icon: "checkCircle" as const,
          },
        ].map((k) => (
          <div className="adm-kpi" key={k.label}>
            <div className="adm-kpi-top">
              <span className="adm-kpi-icon">
                <Icon name={k.icon} size={16} />
              </span>
              <span className="adm-kpi-label">{k.label}</span>
            </div>
            <div className="adm-kpi-value">{k.value}</div>
            <div className="adm-kpi-foot">
              <span>{k.note}</span>
            </div>
          </div>
        ))}
      </div>

      {tab === "team" &&
        (memberRows.length === 0 ? (
          <div className="sm-empty">
            <span className="sm-empty-ic">
              <Icon name="sales" size={22} />
            </span>
            <b>No sales team members yet</b>
            <p>Sales accounts are created only by an admin. Each member gets a referral code and link as soon as they&apos;re added.</p>
            <Link href="/admin/sales/new" className="btn btn-gold btn-sm">
              <Icon name="plus" size={13} /> Add team member
            </Link>
          </div>
        ) : (
          <div className="table-wrap sm-table-wrap">
            <FilterBar
              basePath="/admin/sales"
              values={{ q: params.q, mstatus: params.mstatus, mlevel: params.mlevel, mteam: params.mteam, mdue: params.mdue, msales: params.msales, from: params.from, to: params.to, range: params.range }}
              search={{ placeholder: "Search name, e-mail, code or number" }}
              selects={[
                {
                  name: "mstatus",
                  label: "Status",
                  options: [
                    { value: "active", label: "Active" },
                    { value: "inactive", label: "Inactive" },
                    { value: "invite", label: "Invite pending" },
                  ],
                },
                {
                  name: "mlevel",
                  label: "Place",
                  options: [
                    { value: "top", label: "Top of tree" },
                    { value: "under", label: "Under a sponsor" },
                  ],
                },
                {
                  name: "mteam",
                  label: "Own team",
                  options: [
                    { value: "yes", label: "Has a team" },
                    { value: "no", label: "No team yet" },
                  ],
                },
                {
                  name: "msales",
                  label: "Sales",
                  options: [
                    { value: "yes", label: "Has sales" },
                    { value: "no", label: "No sales yet" },
                  ],
                },
                {
                  name: "mdue",
                  label: "Commission",
                  options: [
                    { value: "due", label: "Has money due" },
                    { value: "none", label: "Nothing due" },
                  ],
                },
              ]}
              dates
              right={<span className="text-xs text-muted">{shownMembers.length === memberRows.length ? `${memberRows.length} member${memberRows.length === 1 ? "" : "s"}` : `${shownMembers.length} of ${memberRows.length} member${memberRows.length === 1 ? "" : "s"}`}</span>}
            />
            <table className="dtable sm-table">
              <thead>
                <tr>
                  <th>Member</th>
                  <th>Status</th>
                  <th>Referral code</th>
                  <th>Sponsor · Team</th>
                  <th>Sign-ups</th>
                  <th>Own sales</th>
                  <th>From team</th>
                  <th>Due</th>
                  <th>Paid</th>
                  <th>This month</th>
                  <th>Commission</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {shownMembers.length === 0 && (
                  <tr>
                    <td colSpan={12} className="text-sm text-muted" style={{ padding: 24, textAlign: "center" }}>
                      No member matches these filters.
                    </td>
                  </tr>
                )}
                {shownMembers.map((m) => {
                  const st = perMember(m.id);
                  const fr = franchiseOf.get(m.id);
                  const target = targetBy.get(m.id);
                  const auth = authInfo.get(m.id);
                  const invitePending = !!auth && !auth.confirmed;
                  const sponsor = m.referred_by ? memberById.get(m.referred_by) : undefined;
                  const pctOfTarget = target ? Math.round((st.monthRevenue / target) * 100) : null;
                  return (
                    <DrawerRow
                      key={m.id}
                      className={m.status === "active" ? undefined : "sm-row-off"}
                      title={displayName(m)}
                      sub={
                        <>
                          <StatusBadge tone={m.status === "active" ? "success" : "neutral"}>{m.status === "active" ? "Active" : "Inactive"}</StatusBadge>
                          {invitePending && <StatusBadge tone="warning">Invite pending</StatusBadge>}
                          <span>{auth?.email ?? ""}</span>
                        </>
                      }
                      details={
                        <>
                          <DetailSection title="Profile">
                            <DetailList
                              items={[
                                { label: "E-mail", value: auth?.email ?? "—" },
                                { label: "Mobile", value: m.mobile || "—" },
                                { label: "Member since", value: fmtDate(m.created_at) },
                                { label: "Sign-in", value: invitePending ? "Invite not accepted yet" : "Can sign in" },
                              ]}
                            />
                          </DetailSection>
                          <DetailSection title="Referral">
                            <DetailList
                              items={[
                                { label: "Code", value: m.referral_code ?? "Not generated" },
                                { label: "Link", value: m.referral_code ? <span className="admin-code">{`/register?ref=${m.referral_code}`}</span> : null },
                                { label: "Customer sign-ups", value: String(referredCount[m.id] ?? 0) },
                                { label: "Commission rate", value: m.sales_commission_pct != null ? `${m.sales_commission_pct}%` : `${settings.sales.default_commission_pct}% (default)` },
                              ]}
                            />
                          </DetailSection>
                          <DetailSection title="Team">
                            <DetailList
                              items={[
                                { label: "Sponsor", value: sponsor ? displayName(sponsor) : "Top of the tree" },
                                { label: "Direct members", value: (childrenOf.get(m.id) ?? []).map((k) => displayName(k)).join(", ") || "None" },
                                { label: "Total team", value: String(teamSize(m.id)) },
                              ]}
                            />
                          </DetailSection>
                          <DetailSection title="Performance">
                            <DetailList
                              items={[
                                { label: "Own sales", value: String(st.sales) },
                                { label: "Earned from team", value: fmtAdmin(st.teamEarned) },
                                ...(fr ? [{ label: "Franchise commission", value: `${fmtAdmin(st.franchiseEarned)} (${fr.commission_pct}% · ${franchiseTitle(fr)})` }] : []),
                                { label: "Commission due", value: fmtAdmin(st.pending) },
                                { label: "Commission paid", value: fmtAdmin(st.paid) },
                                { label: "This month", value: fmtAdmin(st.monthRevenue) },
                                { label: "Monthly target", value: target ? `${fmtAdmin(target)} (${pctOfTarget}% reached)` : "Not set" },
                              ]}
                            />
                          </DetailSection>
                          <DetailSection title="Payout details">
                            <DetailList
                              items={[
                                {
                                  label: "Method",
                                  value:
                                    m.payout_method === "bank"
                                        ? "Bank (India)"
                                        : m.payout_method === "iban"
                                          ? "International (IBAN)"
                                          : "Not added yet",
                                },
                                { label: "Account holder", value: m.payout_method === "bank" || m.payout_method === "iban" ? m.payout_bank_holder_name : null },
                                { label: "Account no.", value: m.payout_method === "bank" ? m.payout_bank_account : null },
                                { label: "IFSC", value: m.payout_method === "bank" ? m.payout_bank_ifsc : null },
                                { label: "Bank", value: m.payout_method === "iban" ? m.payout_bank_name : null },
                                { label: "IBAN", value: m.payout_method === "iban" ? m.payout_iban : null },
                                { label: "SWIFT", value: m.payout_method === "iban" ? m.payout_swift : null },
                              ]}
                            />
                          </DetailSection>
                          <div className="drw-actions">
                            <Link href={`/admin/sales/members/${m.id}`} className="btn btn-gold btn-sm">
                              <Icon name="edit" size={13} /> Edit member
                            </Link>
                            <Link href={`/admin/sales?tab=sales&sales=${m.id}`} className="btn btn-secondary btn-sm">
                              View their sales
                            </Link>
                            <Link href={`/admin/users/${m.id}`} className="btn btn-secondary btn-sm">
                              Full account
                            </Link>
                          </div>
                        </>
                      }
                    >
                      <td>
                        <div className="sm-member">
                          <span className="sm-av"><Icon name="creators" size={18} /></span>
                          <div className="sm-id">
                            <Link className="sm-name" href={`/admin/users/${m.id}`}>
                              {displayName(m)}
                            </Link>
                            <small>{auth?.email ?? "—"}</small>
                            {fr && (
                              <span className="fr-badge" title={`${fr.commission_pct}% on every sale in the area`}>
                                <Icon name={fr.kind === "state" ? "flag" : "globe"} size={11} /> {franchiseTitle(fr)}
                              </span>
                            )}
                          </div>
                        </div>
                      </td>
                      <td>
                        <div className="sm-status-cell">
                          <SalesStatusToggle userId={m.id} active={m.status === "active"} name={displayName(m)} />
                          {invitePending && <StatusBadge tone="warning">Invite pending</StatusBadge>}
                        </div>
                      </td>
                      <td>
                        {m.referral_code ? (
                          <div className="sm-code-cell">
                            <b>{m.referral_code}</b>
                            <CopyLinkButton path={`/register?ref=${m.referral_code}`} label="Link" className="btn btn-ghost btn-sm" />
                          </div>
                        ) : (
                          <span className="text-muted">—</span>
                        )}
                      </td>
                      <td>
                        <div className="sm-id">
                          <span>{sponsor ? displayName(sponsor) : "Top of tree"}</span>
                          <small>
                            {(childrenOf.get(m.id) ?? []).length} direct · {teamSize(m.id)} total
                          </small>
                        </div>
                      </td>
                      <td>{referredCount[m.id] ?? 0}</td>
                      <td>{st.sales}</td>
                      <td>{fmtAdmin(st.teamEarned)}</td>
                      <td className={st.pending > 0 ? "sm-warn" : undefined}>{fmtAdmin(st.pending)}</td>
                      <td>{fmtAdmin(st.paid)}</td>
                      <td>
                        <div className="sm-id">
                          <span>{fmtAdmin(st.monthRevenue)}</span>
                          {target ? (
                            <span className="sm-mini">
                              <i>
                                <em style={{ width: `${Math.min(100, pctOfTarget ?? 0)}%` }} />
                              </i>
                              {pctOfTarget}% of {fmtAdmin(target)}
                            </span>
                          ) : (
                            <small>No target</small>
                          )}
                        </div>
                      </td>
                      <td>
                        <b className="sm-pct-val">{m.sales_commission_pct != null ? `${m.sales_commission_pct}%` : `${settings.sales.default_commission_pct}%`}</b>
                        {m.sales_commission_pct == null && <small className="text-muted"> default</small>}
                      </td>
                      <td>
                        <div className="sm-actions">
                          {invitePending && <ActionForm action={resendSalesInvite.bind(null, m.id)} submitLabel="Resend" submitClassName="btn btn-ghost btn-sm" inline />}
                          <Link href={`/admin/sales/members/${m.id}`} className="btn btn-secondary btn-sm" title="Edit member">
                            <Icon name="edit" size={13} /> {m.referral_code ? "Edit" : "Set up"}
                          </Link>
                        </div>
                      </td>
                    </DrawerRow>
                  );
                })}
              </tbody>
            </table>
          </div>
        ))}

      {tab === "tree" && (
        <SectionCard title="Team Tree">
          <p className="text-xs text-muted mb-12">
            Each member sits under the sponsor whose referral code they joined with. When someone sells, their sponsors up to{" "}
            <b>{settings.sales.override_pcts.length}</b> level{settings.sales.override_pcts.length === 1 ? "" : "s"} above earn team commission (
            <Link className="link" href="/admin/sales/settings">
              change
            </Link>
            ).
          </p>
          {memberRows.length === 0 ? <div className="text-sm text-muted">No team members yet.</div> : <TeamTreeChart roots={treeRoots} />}
        </SectionCard>
      )}

      {tab === "sales" && (
        <div className="table-wrap">
          <FilterBar
            basePath="/admin/sales/referrals"
            values={params}
            search={{ placeholder: "Search member, customer or item" }}
            dates
            selects={[
              { name: "status", label: "Commission", options: REFERRAL_STATUSES.map((s) => ({ value: s, label: humanize(s) })) },
              {
                name: "src",
                label: "Source",
                options: [
                  { value: "onsite", label: "On-site sales" },
                  { value: "platform", label: "Platform sales" },
                ],
              },
            ]}
            right={
              <ExportCsvButton
                filename="brandgills-referral-sales.csv"
                headers={["Reference", "Date", "Sales member", "Customer", "Source", "Item", `Sale (${ADMIN_CURRENCY_CODE})`, "Commission %", `Commission (${ADMIN_CURRENCY_CODE})`, "Status"]}
                rows={saleRows.map((s) => [
                  saleRef(s),
                  fmtDate(s.created_at),
                  displayName(people.get(s.sales_id)),
                  s.customer_id ? displayName(people.get(s.customer_id)) : s.customer_name ?? "",
                  s.source,
                  s.item_label,
                  toAdmin(s.sale_amount),
                  Number(s.commission_pct),
                  toAdmin(s.commission_amount),
                  s.status,
                ])}
              />
            }
          />
          <DataTable<ReferralSale>
            rows={saleRows}
            emptyTitle="No referral sales yet"
            emptyDesc="Membership purchases by referred users are added automatically; use “Record a sale” for the rest."
            columns={[
              {
                label: "Sale",
                render: (s) => (
                  <div className="admin-user-cell">
                    <span className="cell-primary">{s.item_label}</span>
                    <span className="text-xs text-muted">
                      {displayName(people.get(s.sales_id))} → {s.customer_id ? displayName(people.get(s.customer_id)) : s.customer_name || "—"} · {humanize(s.source)} ·{" "}
                      {fmtDate(s.created_at)}
                    </span>
                  </div>
                ),
              },
              {
                label: "Type",
                render: (s) =>
                  s.level > 0 ? (
                    <span title={s.earned_from_id ? `Sold by ${displayName(people.get(s.earned_from_id))}` : undefined}>
                      <StatusBadge tone="gold">{saleKindLabel(s)}</StatusBadge>
                    </span>
                  ) : (
                    <StatusBadge tone="info">Direct</StatusBadge>
                  ),
              },
              { label: "ID", render: (s) => <span className="mono">{saleRef(s)}</span>, nowrap: true },
              { label: "Amount", render: (s) => fmtAdmin(Number(s.sale_amount)), align: "right" as const, nowrap: true },
              { label: "Commission", render: (s) => `${fmtAdmin(Number(s.commission_amount))} (${s.commission_pct}%)`, align: "right" as const, nowrap: true },
              {
                label: "Status",
                render: (s) => (
                  <>
                    <StatusBadge tone={REFERRAL_TONE[s.status]}>{s.status === "pending" && s.source === "onsite" && s.level === 0 ? "Pending review" : humanize(s.status)}</StatusBadge>
                    {s.expired_at && (
                      <>
                        {" "}
                        <StatusBadge tone="danger">Client expired</StatusBadge>
                      </>
                    )}
                  </>
                ),
              },
              {
                label: "",
                render: (s) => (
                  <div className="admin-inline-actions">
                    {s.status === "pending" && <ActionForm action={setReferralStatus.bind(null, s.id, "approved")} submitLabel="Approve" inline />}
                    {s.status === "approved" && (
                      <ActionForm action={setReferralStatus.bind(null, s.id, "paid")} submitLabel="Mark paid" inline confirmMessage="Mark this commission as paid?">
                        <input name="note" placeholder="Payment ref" className="admin-input-sm" />
                      </ActionForm>
                    )}
                    {(s.status === "pending" || s.status === "approved") && (
                      <ActionForm action={setReferralStatus.bind(null, s.id, "rejected")} submitLabel="Reject" submitClassName="btn btn-ghost btn-sm" inline confirmMessage="Reject this commission?" />
                    )}
                    {s.source === "onsite" && s.level === 0 && !s.recurring_parent_id && (s.status === "approved" || s.status === "paid") && !s.expired_at && (
                      <ActionForm
                        action={expireOnsiteClient.bind(null, s.id)}
                        submitLabel="Expire client"
                        submitClassName="btn btn-ghost btn-sm adm-del"
                        inline
                        confirmMessage={`Expire ${s.customer_name || "this client"}? It shows as Expired in the sales member's My Clients, recurring months stop, and its unpaid commission is cancelled. Paid commission stays.`}
                      >
                        <input name="reason" placeholder="Reason (optional)" className="admin-input-sm" maxLength={200} />
                      </ActionForm>
                    )}
                  </div>
                ),
              },
            ]}
            drawer={(s) => ({
              title: s.item_label,
              sub: (
                <>
                  <StatusBadge tone={REFERRAL_TONE[s.status]}>{humanize(s.status)}</StatusBadge>
                  {s.expired_at && <StatusBadge tone="danger">Client expired</StatusBadge>}
                  {s.level > 0 ? <StatusBadge tone="gold">{saleKindLabel(s)}</StatusBadge> : <StatusBadge tone="info">Direct</StatusBadge>}
                </>
              ),
              body: (
                <>
                  <DetailSection title="Sale">
                    <DetailList
                      items={[
                        { label: "Reference ID", value: saleRef(s) },
                        { label: "Sales member", value: displayName(people.get(s.sales_id)) },
                        { label: s.franchise_kind ? "Sold by (in their area)" : "Sold by (for Team Sales)", value: s.earned_from_id ? displayName(people.get(s.earned_from_id)) : null },
                        { label: "Customer", value: s.customer_id ? displayName(people.get(s.customer_id)) : s.customer_name || "—" },
                        { label: "Website", value: s.source === "onsite" ? "On-site Service Website" : "BrandGills AI Platform" },
                        { label: "Product type", value: humanize(s.item_type) },
                        { label: "Sale amount", value: fmtAdmin(Number(s.sale_amount)) },
                        { label: "Recorded", value: fmtDate(s.created_at) },
                        { label: "Note", value: s.note || null },
                      ]}
                    />
                  </DetailSection>
                  <DetailSection title="Commission">
                    <DetailList
                      items={[
                        { label: "Rate", value: `${s.commission_pct}%` },
                        { label: "Amount", value: fmtAdmin(Number(s.commission_amount)) },
                        { label: "Status", value: humanize(s.status) },
                        { label: "Approved", value: s.approved_at ? fmtDate(s.approved_at) : null },
                        { label: "Paid", value: s.paid_at ? fmtDate(s.paid_at) : null },
                        { label: "Client expired", value: s.expired_at ? fmtDate(s.expired_at) : null },
                      ]}
                    />
                  </DetailSection>
                  <div className="drw-actions">
                    {s.status === "pending" && <ActionForm action={setReferralStatus.bind(null, s.id, "approved")} submitLabel="Approve" inline />}
                    {s.status === "approved" && (
                      <ActionForm action={setReferralStatus.bind(null, s.id, "paid")} submitLabel="Mark paid" inline confirmMessage="Mark this commission as paid?">
                        <input name="note" placeholder="Payment ref" className="admin-input-sm" />
                      </ActionForm>
                    )}
                    {(s.status === "pending" || s.status === "approved") && (
                      <ActionForm action={setReferralStatus.bind(null, s.id, "rejected")} submitLabel="Reject" submitClassName="btn btn-ghost btn-sm" inline confirmMessage="Reject this commission?" />
                    )}
                    {s.source === "onsite" && s.level === 0 && !s.recurring_parent_id && (s.status === "approved" || s.status === "paid") && !s.expired_at && (
                      <ActionForm
                        action={expireOnsiteClient.bind(null, s.id)}
                        submitLabel="Expire client"
                        submitClassName="btn btn-ghost btn-sm adm-del"
                        inline
                        confirmMessage={`Expire ${s.customer_name || "this client"}? It shows as Expired in the sales member's My Clients, recurring months stop, and its unpaid commission is cancelled. Paid commission stays.`}
                      >
                        <input name="reason" placeholder="Reason (optional)" className="admin-input-sm" maxLength={200} />
                      </ActionForm>
                    )}
                  </div>
                </>
              ),
            })}
          />
          <Pagination basePath="/admin/sales/referrals" values={params} page={page} pageSize={PAGE_SIZE} total={count ?? 0} />
        </div>
      )}

    </div>
  );
}
