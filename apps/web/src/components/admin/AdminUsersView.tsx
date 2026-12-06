import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/ui/PageHeader";
import { DataTable } from "@/components/ui/DataTable";
import { PersonCell } from "@/components/ui/cells";
import { MetricCard } from "@/components/dashboard/MetricCard";
import { FilterBar, Pagination, StatusBadge } from "@/components/admin/AdminUi";
import { ExportCsvButton } from "@/components/ui/ExportCsvButton";
import { ACCOUNT_STATUS_LABEL, ACCOUNT_STATUS_TONE, PAGE_SIZE, accountLabel, displayName, getEmailsMap, getPhotosMap, pageFrom, sanitizeSearch, dateRange } from "@/lib/admin/data";
import { loadUserMetrics, metricsFor } from "@/lib/admin/user-metrics";
import { getLocationScope, intersectIds } from "@/lib/admin/location";
import { COUNTRY_OPTIONS } from "@/lib/currency";
import { Icon } from "@/components/icons/Icon";
import { fmtDate } from "@/lib/format";
import { ACCOUNT_STATUSES, type AccountStatus, type AccountType } from "@brandgills/shared";
import { getAdminMoney } from "@/lib/admin/money";
import { BulkUsersBar } from "@/components/admin/BulkUsersBar";
import { isTrialPlanName } from "@/lib/trial";
import { getFeatured } from "@/lib/featured";
import { FeaturedBadge } from "@/components/ui/FeaturedBadge";

// One list, four views: every user, or just Creators, Brands & Agencies, or the
// Sales team (admin → All Users and its sub-pages). Besides search and status
// it filters by country / location and ranks by real performance numbers.

export type UsersScope = "all" | "creators" | "brands" | "sales";
export type UsersSearch = {
  q?: string;
  role?: string;
  status?: string;
  page?: string;
  country?: string;
  location?: string;
  sort?: string;
  min_rating?: string;
  min_followers?: string;
  min_completed?: string;
  featured?: string;
  from?: string;
  to?: string;
  range?: string;
};

const ROLE_FILTERS = [
  { value: "creator", label: "Creator" },
  { value: "brand", label: "Brand" },
  { value: "agency", label: "Agency" },
  { value: "agent", label: "Agent" },
  { value: "sales", label: "Sales Team" },
  { value: "admin", label: "Administrator" },
];
const BRAND_ROLES = ROLE_FILTERS.filter((f) => ["brand", "agency", "agent"].includes(f.value));

const SORTS: Record<UsersScope, { value: string; label: string }[]> = {
  all: [
    { value: "oldest", label: "Oldest first" },
    { value: "most_completed", label: "Most completed collaborations" },
    { value: "top_rated", label: "Highest rated" },
  ],
  creators: [
    { value: "oldest", label: "Oldest first" },
    { value: "top_rated", label: "Highest rated" },
    { value: "most_completed", label: "Most completed collaborations" },
    { value: "most_followers", label: "Most followers" },
    { value: "top_earners", label: "Top earners" },
  ],
  brands: [
    { value: "oldest", label: "Oldest first" },
    { value: "top_rated", label: "Highest rated" },
    { value: "most_completed", label: "Most completed collaborations" },
    { value: "most_campaigns", label: "Most campaigns" },
    { value: "top_spenders", label: "Top spenders" },
  ],
  sales: [{ value: "oldest", label: "Oldest first" }],
};

const TITLE: Record<UsersScope, string> = { all: "All Users", creators: "Creators", brands: "Brands & Agencies", sales: "Sales Team" };
const NO_MATCH = "00000000-0000-0000-0000-000000000000";

interface UserRow {
  id: string;
  account_type: AccountType;
  status: AccountStatus;
  full_name: string | null;
  business_name: string | null;
  username: string | null;
  mobile: string | null;
  country: string | null;
  wallet_balance: number;
  credits: number;
  membership_plan: string | null;
  metadata: Record<string, unknown> | null;
  created_at: string;
}

const COLUMNS =
  "id, account_type, status, full_name, business_name, username, mobile, country, wallet_balance, credits, membership_plan, metadata, created_at";

export async function AdminUsersView({ scope, params, basePath }: { scope: UsersScope; params: UsersSearch; basePath: string }) {
  const { fmtAdmin, toAdmin, ADMIN_CURRENCY_CODE } = await getAdminMoney();
  const page = pageFrom(params.page);
  const q = sanitizeSearch(params.q);
  const roleOptions = scope === "all" ? ROLE_FILTERS : scope === "brands" ? BRAND_ROLES : [];
  const role = roleOptions.some((f) => f.value === params.role) ? params.role : undefined;
  const status = ACCOUNT_STATUSES.includes(params.status as AccountStatus) ? (params.status as AccountStatus) : undefined;
  // The top-bar location (if any) wins over this page's own country filter.
  const geo = await getLocationScope();
  const country = geo.country ?? (COUNTRY_OPTIONS.some((c) => c.code === params.country) ? params.country : undefined);
  const location = geo.country ? "" : sanitizeSearch(params.location);
  const sort = SORTS[scope].some((s) => s.value === params.sort) ? params.sort! : "newest";
  const minRating = Number(params.min_rating) || 0;
  const minFollowers = Number(params.min_followers) || 0;
  const minCompleted = Number(params.min_completed) || 0;
  const ranking = sort !== "newest" && sort !== "oldest";
  const performanceFilter = minRating > 0 || minFollowers > 0 || minCompleted > 0;
  // Featured creators and brands (Admin → Featured): a badge on each, and a filter.
  const featured = scope === "sales" ? new Map() : await getFeatured();
  const featuredOnly = scope !== "sales" && params.featured === "1";

  const supabase = await createClient();
  // Brand / Agency / Agent are all "brand" accounts, told apart by their
  // business_type label (missing = brand, for accounts created before it).
  const typeFilter = (type: string) =>
    type === "brand"
      ? { account: "brand", businessOr: "metadata->>business_type.eq.brand,metadata->>business_type.is.null" }
      : type === "agency" || type === "agent"
        ? { account: "brand", businessOr: `metadata->>business_type.eq.${type}` }
        : { account: type, businessOr: null };
  const countType = async (type: string) => {
    const f = typeFilter(type);
    let cq = supabase.from("profiles").select("id", { count: "exact", head: true }).eq("account_type", f.account);
    if (f.businessOr) cq = cq.or(f.businessOr);
    // The stat cards follow the top-bar location, like the table below them.
    if (geo.country) cq = cq.eq("country", geo.country);
    if (geo.ids) cq = cq.in("id", geo.ids);
    return (await cq).count ?? 0;
  };

  // City / state text matches a creator's profile location.
  let locationIds: string[] | null = null;
  if (location) {
    const { data } = await supabase.from("creator_profiles").select("profile_id").ilike("location", `%${location}%`).limit(1000);
    locationIds = (data ?? []).map((r) => r.profile_id as string);
    if (locationIds.length === 0) locationIds = [NO_MATCH];
  }

  const filtered = (query: ReturnType<typeof baseQuery>) => {
    let next = query;
    if (scope === "creators") next = next.eq("account_type", "creator");
    else if (scope === "brands") next = next.eq("account_type", "brand");
    else if (scope === "sales") next = next.eq("account_type", "sales");
    if (role) {
      const f = typeFilter(role);
      next = next.eq("account_type", f.account);
      if (f.businessOr) next = next.or(f.businessOr);
    }
    if (status) next = next.eq("status", status);
    const { fromIso, toIso } = dateRange(params.from, params.to);
    if (fromIso) next = next.gte("created_at", fromIso);
    if (toIso) next = next.lte("created_at", toIso);
    if (country) next = next.eq("country", country);
    const idFilter = intersectIds(intersectIds(locationIds, featuredOnly ? (featured.size ? [...featured.keys()] : [NO_MATCH]) : null), geo.ids);
    if (idFilter) next = next.in("id", idFilter);
    if (q) next = next.or(`full_name.ilike.%${q}%,business_name.ilike.%${q}%,username.ilike.%${q}%,mobile.ilike.%${q}%`);
    return next;
  };
  function baseQuery() {
    return supabase.from("profiles").select(COLUMNS, { count: "exact" });
  }

  const needsMetrics = scope === "creators" || scope === "brands" || ranking || performanceFilter;
  const [metrics, counts] = await Promise.all([
    needsMetrics ? loadUserMetrics() : Promise.resolve(null),
    Promise.all([countType("creator"), countType("brand"), countType("agency"), countType("agent"), countType("sales")]),
  ]);
  const [creators, brands, agencies, agents, sales] = counts;

  let rows: UserRow[];
  let total: number;
  if (ranking || performanceFilter) {
    // Ranking needs every matching user, so rank in memory (capped) and page afterwards.
    const { data } = await filtered(baseQuery()).order("created_at", { ascending: false }).limit(5000);
    const m = (id: string) => metricsFor(metrics!, id);
    let all = ((data ?? []) as UserRow[]).filter((r) => {
      const x = m(r.id);
      return x.rating >= minRating && x.followers >= minFollowers && x.completed >= minCompleted;
    });
    const by: Record<string, (r: UserRow) => number> = {
      top_rated: (r) => m(r.id).rating * 1000 + m(r.id).reviews,
      most_completed: (r) => m(r.id).completed,
      most_followers: (r) => m(r.id).followers,
      top_earners: (r) => m(r.id).earned,
      most_campaigns: (r) => m(r.id).campaigns,
      top_spenders: (r) => m(r.id).spent,
    };
    if (by[sort]) all = [...all].sort((a, b) => by[sort](b) - by[sort](a));
    else if (sort === "oldest") all = [...all].reverse();
    total = all.length;
    rows = all.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  } else {
    const { data, count } = await filtered(baseQuery())
      .order("created_at", { ascending: sort === "oldest" })
      .range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);
    rows = (data ?? []) as UserRow[];
    total = count ?? 0;
  }

  const [emails, photos, { data: planRows }] = await Promise.all([
    getEmailsMap(rows.map((r) => r.id)),
    getPhotosMap(rows.map((r) => r.id)),
    supabase.from("membership_plans").select("id, name").eq("active", true).order("sort_order"),
  ]);
  const plans = ((planRows ?? []) as { id: string; name: string }[]).filter((p) => !isTrialPlanName(p.name));
  const countryName = (code: string | null) => COUNTRY_OPTIONS.find((c) => c.code === code)?.label ?? "—";
  const showCreatorCols = scope === "creators";
  const showBrandCols = scope === "brands";

  const selects = [
    ...(roleOptions.length ? [{ name: "role", label: "Type", options: roleOptions }] : []),
    { name: "status", label: "Status", options: ACCOUNT_STATUSES.map((s) => ({ value: s, label: ACCOUNT_STATUS_LABEL[s] })) },
    ...(geo.country ? [] : [{ name: "country", label: "Country", options: COUNTRY_OPTIONS.map((c) => ({ value: c.code, label: c.label })) }]),
    ...(scope !== "sales"
      ? [
          { name: "featured", label: "Featured", options: [{ value: "1", label: "Featured only" }] },
          { name: "min_rating", label: "Rating", options: [{ value: "3", label: "3★ and up" }, { value: "4", label: "4★ and up" }, { value: "4.5", label: "4.5★ and up" }] },
          { name: "min_completed", label: "Completed", options: [{ value: "1", label: "1+ collaborations" }, { value: "5", label: "5+ collaborations" }, { value: "10", label: "10+ collaborations" }] },
        ]
      : []),
    ...(scope === "creators" || scope === "all"
      ? [
          {
            name: "min_followers",
            label: "Followers",
            options: [
              { value: "1000", label: "1K+" },
              { value: "10000", label: "10K+" },
              { value: "100000", label: "100K+" },
              { value: "1000000", label: "1M+" },
            ],
          },
        ]
      : []),
    { name: "sort", label: "Sort", options: SORTS[scope] },
  ];

  const columns = [
    {
      // Tick boxes for bulk actions (BulkUsersBar). Administrators can't be changed in bulk.
      label: "",
      width: "36px",
      render: (r: UserRow) =>
        r.account_type === "admin" ? null : (
          <input
            type="checkbox"
            className="bub-box"
            data-bulk=""
            data-type={accountLabel(r)}
            data-status={ACCOUNT_STATUS_LABEL[r.status]}
            data-plan={r.membership_plan || "No plan"}
            value={r.id}
            aria-label={`Select ${displayName(r)}`}
          />
        ),
    },
    {
      label: "User",
      render: (r: UserRow) => (
        <PersonCell href={`/admin/users/${r.id}`} name={displayName(r)} avatarUrl={photos.get(r.id)} badge={featured.has(r.id) ? <FeaturedBadge rank={featured.get(r.id)?.rank} /> : null} sub={<>{emails.get(r.id) ?? (r.username ? `@${r.username}` : "")}</>} />
      ),
    },
    { label: "Type", render: (r: UserRow) => accountLabel(r) },
    { label: "Country", render: (r: UserRow) => countryName(r.country) },
    { label: "Status", render: (r: UserRow) => <StatusBadge tone={ACCOUNT_STATUS_TONE[r.status]}>{ACCOUNT_STATUS_LABEL[r.status]}</StatusBadge> },
    ...(metrics && scope !== "sales"
      ? [
          {
            label: "Rating",
            render: (r: UserRow) => {
              const x = metricsFor(metrics, r.id);
              return x.reviews ? `${x.rating.toFixed(1)} ★ (${x.reviews})` : <span className="text-muted">—</span>;
            },
          },
          { label: "Completed", render: (r: UserRow) => metricsFor(metrics, r.id).completed, align: "right" as const, nowrap: true },
        ]
      : []),
    ...(metrics && showCreatorCols
      ? [
          { label: "Followers", render: (r: UserRow) => metricsFor(metrics, r.id).followers.toLocaleString("en-IN"), align: "right" as const, nowrap: true },
          { label: "Earned", render: (r: UserRow) => fmtAdmin(metricsFor(metrics, r.id).earned), align: "right" as const, nowrap: true },
        ]
      : []),
    ...(metrics && showBrandCols
      ? [
          { label: "Campaigns", render: (r: UserRow) => metricsFor(metrics, r.id).campaigns, align: "right" as const, nowrap: true },
          { label: "Spent", render: (r: UserRow) => fmtAdmin(metricsFor(metrics, r.id).spent), align: "right" as const, nowrap: true },
        ]
      : []),
    ...(!showCreatorCols && !showBrandCols
      ? [
          { label: "Wallet", render: (r: UserRow) => fmtAdmin(Number(r.wallet_balance ?? 0)), align: "right" as const, nowrap: true },
          { label: "Credits", render: (r: UserRow) => r.credits ?? 0, align: "right" as const, nowrap: true },
          { label: "Membership", render: (r: UserRow) => r.membership_plan || <span className="text-muted">—</span> },
        ]
      : []),
    { label: "Joined", render: (r: UserRow) => fmtDate(r.created_at), nowrap: true },
    {
      label: "",
      render: (r: UserRow) => (
        <Link href={`/admin/users/${r.id}`} className="btn btn-secondary btn-sm">
          Manage
        </Link>
      ),
    },
  ];

  return (
    <div>
      <PageHeader
        title={TITLE[scope]}
        actions={
          <Link href="/admin/sales?add=1" className="btn btn-gold">
            <Icon name="plus" size={15} /> Add Sales Member
          </Link>
        }
      />

      {scope === "all" && (
        <div className="grid grid-5 mb-16">
          <MetricCard label="Creators" value={creators} icon="creators" note="Influencer accounts" />
          <MetricCard label="Brands" value={brands} icon="building" note="Brand Portal" />
          <MetricCard label="Agencies" value={agencies} icon="brands" note="Brand Portal" />
          <MetricCard label="Agents" value={agents} icon="users" note="Brand Portal" />
          <MetricCard label="Sales Team" value={sales} icon="sales" note="Added by admin" />
        </div>
      )}
      {scope === "creators" && (
        <div className="grid grid-3 mb-16">
          <MetricCard label="Creators" value={creators} icon="creators" note="Influencer accounts" />
          <MetricCard label="Matching filters" value={total} icon="filter" note="Current view" />
          <MetricCard label="Rated creators" value={metrics ? rows.filter((r) => metricsFor(metrics, r.id).reviews > 0).length : 0} icon="star" note="On this page" />
        </div>
      )}
      {scope === "brands" && (
        <div className="grid grid-4 mb-16">
          <MetricCard label="Brands" value={brands} icon="building" note="Brand Portal" />
          <MetricCard label="Agencies" value={agencies} icon="brands" note="Brand Portal" />
          <MetricCard label="Agents" value={agents} icon="users" note="Brand Portal" />
          <MetricCard label="Matching filters" value={total} icon="filter" note="Current view" />
        </div>
      )}
      {scope === "sales" && (
        <div className="grid grid-2 mb-16">
          <MetricCard label="Sales Team" value={sales} icon="sales" note="Added by admin" />
          <MetricCard label="Matching filters" value={total} icon="filter" note="Current view" />
        </div>
      )}

      <div className="table-wrap">
        <FilterBar
          basePath={basePath}
          values={params}
          search={{ placeholder: "Name, username or mobile" }}
          dates
          selects={selects}
          texts={!geo.country && (scope === "creators" || scope === "all") ? [{ name: "location", placeholder: "City or state" }] : []}
          right={
            <ExportCsvButton
              filename={`brandgills-${scope === "all" ? "users" : scope}.csv`}
              headers={["Name", "Email", "Role", "Country", "Status", "Mobile", `Wallet (${ADMIN_CURRENCY_CODE})`, "Credits", "Membership", "Joined"]}
              rows={rows.map((r) => [
                displayName(r),
                emails.get(r.id) ?? "",
                accountLabel(r),
                countryName(r.country),
                ACCOUNT_STATUS_LABEL[r.status],
                r.mobile ?? "",
                toAdmin(r.wallet_balance),
                r.credits ?? 0,
                r.membership_plan ?? "",
                fmtDate(r.created_at),
              ])}
            />
          }
        />
        <BulkUsersBar plans={plans} />
        <DataTable<UserRow> rows={rows} emptyTitle="No users match" emptyDesc="Try a different search or clear the filters." columns={columns} />
        <Pagination basePath={basePath} values={params} page={page} pageSize={PAGE_SIZE} total={total} />
      </div>
    </div>
  );
}
