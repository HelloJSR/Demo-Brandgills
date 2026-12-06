import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { getPublicProfilesByIds } from "@/lib/collaboration-data";
import { ACCOUNT_STATUS_LABEL, ACCOUNT_STATUS_TONE, PAGE_SIZE, accountLabel, displayName, getEmailsMap, pageFrom, sanitizeSearch } from "@/lib/admin/data";
import { Pagination, StatusBadge } from "@/components/admin/AdminUi";
import { FilterSelect } from "@/components/admin/FilterSelect";
import { getLocationScope, intersectIds } from "@/lib/admin/location";
import { loadUserMetrics, metricsFor, type UserMetrics } from "@/lib/admin/user-metrics";
import { COUNTRY_OPTIONS } from "@/lib/currency";
import { City, State } from "country-state-city";
import { ExportCsvButton } from "@/components/ui/ExportCsvButton";
import { Icon, type IconName } from "@/components/icons/Icon";
import { VerifiedBadge } from "@/components/ui/VerifiedBadge";
import { fmtDate, fmtNumber, initialsOf, nowMs } from "@/lib/format";
import { ACCOUNT_STATUSES, type AccountStatus, type AccountType } from "@brandgills/shared";
import { franchiseTitle, listFranchisePartners, type FranchisePartner } from "@/lib/franchise";
import { getAdminMoney } from "@/lib/admin/money";
import { BulkUsersBar } from "@/components/admin/BulkUsersBar";
import { isTrialPlanName } from "@/lib/trial";
import { getFeatured } from "@/lib/featured";
import { FeaturedBadge } from "@/components/ui/FeaturedBadge";

// Admin → All Users → Creators / Brands & Agencies / Sales. One page per side
// of the platform: segment KPIs, status chips, search and a table with the
// columns that matter for that kind of account.

export type UserSegment = "creators" | "brands" | "sales";
type Search = {
  q?: string;
  status?: string;
  view?: string;
  page?: string;
  country?: string;
  location?: string;
  state?: string;
  city?: string;
  sort?: string;
  min_rating?: string;
  min_followers?: string;
  min_completed?: string;
  featured?: string;
};

/** "Compare the best" rankings — built from real reviews, collaborations, followers, payouts and campaigns. */
const SORTS: Record<UserSegment, { value: string; label: string }[]> = {
  creators: [
    { value: "top_rated", label: "Highest rated" },
    { value: "most_completed", label: "Most completed collaborations" },
    { value: "most_followers", label: "Most followers" },
    { value: "top_earners", label: "Top earners" },
    { value: "oldest", label: "Oldest first" },
  ],
  brands: [
    { value: "top_rated", label: "Highest rated" },
    { value: "most_completed", label: "Most completed collaborations" },
    { value: "most_campaigns", label: "Most campaigns" },
    { value: "top_spenders", label: "Top spenders" },
    { value: "oldest", label: "Oldest first" },
  ],
  sales: [{ value: "oldest", label: "Oldest first" }],
};
const NO_MATCH = "00000000-0000-0000-0000-000000000000";

/** What a KPI tile filters the list to. */
type View = "" | "active" | "pending" | "blocked" | "new" | "verified" | "agencies";
const VIEWS: View[] = ["active", "pending", "blocked", "new", "verified", "agencies"];

interface Row {
  id: string;
  account_type: AccountType;
  status: AccountStatus;
  full_name: string | null;
  business_name: string | null;
  username: string | null;
  mobile: string | null;
  category: string | null;
  wallet_balance: number;
  credits: number;
  membership_plan: string | null;
  metadata: Record<string, unknown> | null;
  referral_code: string | null;
  sales_commission_pct: number | null;
  created_at: string;
}

const META: Record<UserSegment, { title: string; sub: string; icon: IconName; types: AccountType[]; path: string }> = {
  creators: { title: "Creators", sub: "Influencer accounts — reach, niche, verification and membership.", icon: "creators", types: ["creator"], path: "/admin/users/creators" },
  brands: { title: "Brands & Agencies", sub: "Brand Portal accounts — brands, agencies and agents, with their campaigns and wallet.", icon: "building", types: ["brand", "agency"], path: "/admin/users/brands" },
  sales: { title: "Sales Team", sub: "Sales members — referral codes, customers brought in and commission earned.", icon: "sales", types: ["sales"], path: "/admin/users/sales" },
};

const STATUS_CHIPS: { value: string; label: string }[] = [{ value: "", label: "All" }, ...ACCOUNT_STATUSES.map((s) => ({ value: s, label: ACCOUNT_STATUS_LABEL[s] }))];

function PerfCells({ x }: { x: UserMetrics }) {
  return (
    <>
      <td className="num">{x.reviews ? `${x.rating.toFixed(1)} ★ (${x.reviews})` : <span className="aus-muted">—</span>}</td>
      <td className="num">{x.completed}</td>
    </>
  );
}

function Avatar({ name, url, square }: { name: string; url?: string | null; square?: boolean }) {
  return (
    <span className={`aus-avatar${square ? " is-square" : ""}`} style={url ? { backgroundImage: `url('${url}')` } : undefined}>
      {!url && initialsOf(name)}
    </span>
  );
}

export async function UserSegmentPage({ segment, searchParams }: { segment: UserSegment; searchParams: Promise<Search> }) {
  const { fmtAdmin, toAdmin, ADMIN_CURRENCY_CODE, moneyIcon } = await getAdminMoney();
  const params = await searchParams;
  const meta = META[segment];
  const page = pageFrom(params.page);
  const q = sanitizeSearch(params.q);
  const status = ACCOUNT_STATUSES.includes(params.status as AccountStatus) ? (params.status as AccountStatus) : undefined;
  const supabase = await createClient();
  const since30 = new Date(nowMs() - 30 * 86_400_000).toISOString();
  const view: View = VIEWS.includes(params.view as View) ? (params.view as View) : "";
  // The top-bar location (if any) wins over this page's own country filter.
  const geo = await getLocationScope();
  const country = geo.country ?? (COUNTRY_OPTIONS.some((c) => c.code === params.country) ? params.country : undefined);
  // State and city follow the chosen country (creators: profile location; brands: headquarters).
  const geoStates = segment !== "sales" && country && !geo.country ? State.getStatesOfCountry(country).sort((a, b) => a.name.localeCompare(b.name)) : [];
  const stateSel = geoStates.find((s) => s.name === params.state);
  const geoCities = stateSel
    ? [...new Set(City.getCitiesOfState(country!, stateSel.isoCode).map((c) => c.name))].sort((a, b) => a.localeCompare(b))
    : [];
  const citySel = geoCities.includes(params.city ?? "") ? (params.city as string) : "";
  // Stored places read "City, State, Country"; "Abu Dhabi Emirate" is stored as "Abu Dhabi".
  const location = citySel || (stateSel ? stateSel.name.replace(/\s+(Emirate|Region|Province|Governorate|Prefecture|County)$/i, "") : "");
  const sort = SORTS[segment].some((s) => s.value === params.sort) ? params.sort! : "";
  const minRating = Number(params.min_rating) || 0;
  const minFollowers = segment === "creators" ? Number(params.min_followers) || 0 : 0;
  const minCompleted = Number(params.min_completed) || 0;
  const ranking = !!sort && sort !== "oldest";
  const performanceFilter = segment !== "sales" && (minRating > 0 || minFollowers > 0 || minCompleted > 0);
  // Featured creators / brands (Admin → Featured): a badge on each, and a filter.
  const featured = segment === "sales" ? new Map() : await getFeatured([segment === "creators" ? "creator" : "brand"]);
  const featuredOnly = segment !== "sales" && params.featured === "1";
  const filterActive = !!(country || location || sort || minRating || minFollowers || minCompleted || featuredOnly);

  // Verified creators live in creator_profiles — fetch their ids for the filter.
  const verifiedIds =
    view === "verified" && segment === "creators"
      ? ((await supabase.from("creator_profiles").select("profile_id").eq("verified", true).limit(5000)).data ?? []).map((r) => r.profile_id as string)
      : null;

  // The chosen state / city matches a creator's profile location or a brand's headquarters.
  let locationIds: string[] | null = null;
  if (location) {
    const { data: found } =
      segment === "brands"
        ? await supabase.from("brand_profiles").select("profile_id").ilike("headquarters", `%${location}%`).limit(1000)
        : await supabase.from("creator_profiles").select("profile_id").ilike("location", `%${location}%`).limit(1000);
    locationIds = (found ?? []).map((r) => r.profile_id as string);
    if (locationIds.length === 0) locationIds = [NO_MATCH];
  }

  // ---- the page of accounts ----
  let query = supabase
    .from("profiles")
    .select("id, account_type, status, full_name, business_name, username, mobile, category, wallet_balance, credits, membership_plan, metadata, referral_code, sales_commission_pct, created_at", { count: "exact" })
    .in("account_type", meta.types)
    .order("created_at", { ascending: sort === "oldest" });
  if (status) query = query.eq("status", status);
  if (country) query = query.eq("country", country);
  const idFilter = intersectIds(intersectIds(locationIds, featuredOnly ? (featured.size ? [...featured.keys()] : [NO_MATCH]) : null), geo.ids);
  if (idFilter) query = query.in("id", idFilter);
  if (view === "active") query = query.eq("status", "active");
  if (view === "pending") query = query.in("status", ["pending_verification", "pending_approval"]);
  if (view === "blocked") query = query.in("status", ["suspended", "deactivated", "rejected"]);
  if (view === "new") query = query.gte("created_at", since30);
  if (view === "agencies" && segment === "brands") query = query.or("account_type.eq.agency,metadata->>business_type.eq.agency,metadata->>business_type.eq.agent");
  if (verifiedIds) query = query.in("id", verifiedIds.length ? verifiedIds : ["00000000-0000-0000-0000-000000000000"]);
  if (q) query = query.or(`full_name.ilike.%${q}%,business_name.ilike.%${q}%,username.ilike.%${q}%,mobile.ilike.%${q}%,referral_code.ilike.%${q}%`);

  // ---- segment KPIs ----
  const count = async (build: (b: ReturnType<typeof base>) => ReturnType<typeof base>) => (await build(base())).count ?? 0;
  function base() {
    const b = supabase.from("profiles").select("id", { count: "exact", head: true }).in("account_type", meta.types);
    const inCountry = geo.country ? b.eq("country", geo.country) : b;
    return geo.ids ? inCountry.in("id", geo.ids) : inCountry;
  }
  // Ranking and performance filters need every matching account, so those are
  // applied in memory (capped) and paged afterwards; plain views page in the database.
  const inMemory = ranking || performanceFilter;
  const [{ data, count: dbTotal }, all, active, pending, blocked, new30, metrics] = await Promise.all([
    inMemory ? query.limit(5000) : query.range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1),
    count((b) => b),
    count((b) => b.eq("status", "active")),
    count((b) => b.in("status", ["pending_verification", "pending_approval"])),
    count((b) => b.in("status", ["suspended", "deactivated", "rejected"])),
    count((b) => b.gte("created_at", since30)),
    segment === "sales" ? Promise.resolve(null) : loadUserMetrics(),
  ]);
  // Plans for the bulk bar's "Give a membership plan".
  const { data: planRows } = await supabase.from("membership_plans").select("id, name").eq("active", true).order("sort_order");
  const plans = ((planRows ?? []) as { id: string; name: string }[]).filter((p) => !isTrialPlanName(p.name));
  let rows = (data ?? []) as Row[];
  let total = dbTotal ?? 0;
  if (inMemory && metrics) {
    const m = (id: string) => metricsFor(metrics, id);
    const by: Record<string, (r: Row) => number> = {
      top_rated: (r) => m(r.id).rating * 1000 + m(r.id).reviews,
      most_completed: (r) => m(r.id).completed,
      most_followers: (r) => m(r.id).followers,
      top_earners: (r) => m(r.id).earned,
      most_campaigns: (r) => m(r.id).campaigns,
      top_spenders: (r) => m(r.id).spent,
    };
    let list = rows.filter((r) => m(r.id).rating >= minRating && m(r.id).followers >= minFollowers && m(r.id).completed >= minCompleted);
    if (by[sort]) list = [...list].sort((a, b) => by[sort](b) - by[sort](a));
    total = list.length;
    rows = list.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  }
  const ids = rows.map((r) => r.id);

  const [emails, publicById] = await Promise.all([getEmailsMap(ids), segment === "sales" ? Promise.resolve(new Map()) : getPublicProfilesByIds(ids)]);

  // Segment extras (only for the rows on this page, plus one headline number).
  let extraKpi: { label: string; value: string; icon: IconName; href: string; view?: View } | null = null;
  const followersById = new Map<string, number>();
  const nicheById = new Map<string, { categories: string[]; location: string | null }>();
  const campaignsById = new Map<string, number>();
  const salesById = new Map<string, { sales: number; amount: number; commission: number; customers: number }>();
  // Sales members who are also a State / Country Franchise Partner.
  const franchiseById = new Map<string, FranchisePartner>(segment === "sales" ? (await listFranchisePartners()).rows.map((p) => [p.profile_id, p]) : []);

  if (segment === "creators") {
    const [{ count: verified }, { data: cps }, { data: socials }] = await Promise.all([
      supabase.from("creator_profiles").select("profile_id", { count: "exact", head: true }).eq("verified", true),
      ids.length ? supabase.from("creator_profiles").select("profile_id, categories, location").in("profile_id", ids) : Promise.resolve({ data: [] }),
      ids.length ? supabase.from("social_accounts").select("creator_id, followers").in("creator_id", ids) : Promise.resolve({ data: [] }),
    ]);
    extraKpi = { label: "Verified", value: (verified ?? 0).toLocaleString("en-IN"), icon: "shield", href: `${meta.path}?view=verified`, view: "verified" };
    for (const c of (cps ?? []) as { profile_id: string; categories: string[] | null; location: string | null }[]) nicheById.set(c.profile_id, { categories: c.categories ?? [], location: c.location });
    for (const s of (socials ?? []) as { creator_id: string; followers: number | null }[]) followersById.set(s.creator_id, (followersById.get(s.creator_id) ?? 0) + Number(s.followers ?? 0));
  } else if (segment === "brands") {
    const [{ count: agencies }, { data: camps }] = await Promise.all([
      supabase
        .from("profiles")
        .select("id", { count: "exact", head: true })
        .in("account_type", ["brand", "agency"])
        .or("account_type.eq.agency,metadata->>business_type.eq.agency,metadata->>business_type.eq.agent"),
      ids.length ? supabase.from("campaigns").select("brand_id").in("brand_id", ids).limit(5000) : Promise.resolve({ data: [] }),
    ]);
    extraKpi = { label: "Agencies & agents", value: (agencies ?? 0).toLocaleString("en-IN"), icon: "brands", href: `${meta.path}?view=agencies`, view: "agencies" };
    for (const c of (camps ?? []) as { brand_id: string }[]) campaignsById.set(c.brand_id, (campaignsById.get(c.brand_id) ?? 0) + 1);
  } else {
    const [{ data: sales }, { data: customers }, { data: allSales }] = await Promise.all([
      ids.length ? supabase.from("referral_sales").select("sales_id, sale_amount, commission_amount, status").in("sales_id", ids).limit(10000) : Promise.resolve({ data: [] }),
      ids.length ? supabase.from("profiles").select("referred_by").in("referred_by", ids).limit(10000) : Promise.resolve({ data: [] }),
      supabase.from("referral_sales").select("commission_amount, status").in("status", ["approved", "paid"]).limit(10000),
    ]);
    const earned = ((allSales ?? []) as { commission_amount: number }[]).reduce((n, s) => n + Number(s.commission_amount ?? 0), 0);
    extraKpi = { label: "Commission earned", value: fmtAdmin(earned), icon: moneyIcon, href: "/admin/sales" };
    for (const s of (sales ?? []) as { sales_id: string; sale_amount: number; commission_amount: number; status: string }[]) {
      const e = salesById.get(s.sales_id) ?? { sales: 0, amount: 0, commission: 0, customers: 0 };
      if (s.status !== "rejected" && s.status !== "cancelled") {
        e.sales += 1;
        e.amount += Number(s.sale_amount ?? 0);
        if (s.status === "approved" || s.status === "paid") e.commission += Number(s.commission_amount ?? 0);
      }
      salesById.set(s.sales_id, e);
    }
    for (const c of (customers ?? []) as { referred_by: string }[]) {
      const e = salesById.get(c.referred_by) ?? { sales: 0, amount: 0, commission: 0, customers: 0 };
      e.customers += 1;
      salesById.set(c.referred_by, e);
    }
  }

  const kpis: { label: string; value: string; icon: IconName; tone?: string; href: string; view: View | null }[] = [
    { label: `Total ${meta.title.toLowerCase()}`, value: all.toLocaleString("en-IN"), icon: meta.icon, href: meta.path, view: "" },
    { label: "Active", value: active.toLocaleString("en-IN"), icon: "checkCircle", tone: "good", href: `${meta.path}?view=active`, view: "active" },
    { label: "Pending", value: pending.toLocaleString("en-IN"), icon: "clock", tone: pending ? "warn" : undefined, href: `${meta.path}?view=pending`, view: "pending" },
    { label: "Suspended / closed", value: blocked.toLocaleString("en-IN"), icon: "lock", tone: blocked ? "bad" : undefined, href: `${meta.path}?view=blocked`, view: "blocked" },
    { label: "New in 30 days", value: `+${new30.toLocaleString("en-IN")}`, icon: "trendUp", href: `${meta.path}?view=new`, view: "new" },
    ...(extraKpi ? [{ label: extraKpi.label, value: extraKpi.value, icon: extraKpi.icon, href: extraKpi.href, view: extraKpi.view ?? null }] : []),
  ];
  const activePct = all ? Math.round((active / all) * 100) : 0;

  const csv = rows.map((r) => {
    const common = [displayName(r), emails.get(r.id) ?? "", accountLabel(r), ACCOUNT_STATUS_LABEL[r.status], r.mobile ?? ""];
    if (segment === "creators") return [...common, (nicheById.get(r.id)?.categories ?? []).join(" / "), nicheById.get(r.id)?.location ?? "", followersById.get(r.id) ?? 0, r.membership_plan ?? "", fmtDate(r.created_at)];
    if (segment === "brands") return [...common, r.category ?? "", campaignsById.get(r.id) ?? 0, toAdmin(r.wallet_balance), r.credits ?? 0, fmtDate(r.created_at)];
    const s = salesById.get(r.id);
    return [...common, r.referral_code ?? "", s?.customers ?? 0, s?.sales ?? 0, toAdmin(s?.amount ?? 0), toAdmin(s?.commission ?? 0), fmtDate(r.created_at)];
  });
  const csvHeaders = [
    "Name",
    "Email",
    "Type",
    "Status",
    "Mobile",
    ...(segment === "creators"
      ? ["Niche", "Location", "Followers", "Membership", "Joined"]
      : segment === "brands"
        ? ["Industry", "Campaigns", `Wallet (${ADMIN_CURRENCY_CODE})`, "Credits", "Joined"]
        : ["Referral code", "Customers", "Sales", `Sales value (${ADMIN_CURRENCY_CODE})`, `Commission (${ADMIN_CURRENCY_CODE})`, "Joined"]),
  ];

  return (
    <div className="aus">
      <div className="breadcrumb">
        <Link className="bc-link" href="/admin/users">
          All Users
        </Link>
        <Icon name="chevronRight" size={11} />
        <span>{meta.title}</span>
      </div>

      <section className="aus-hero">
        <span className="aus-hero-ic">
          <Icon name={meta.icon} size={22} />
        </span>
        <div className="aus-hero-main">
          <h1>{meta.title}</h1>
          <p>{meta.sub}</p>
        </div>
        <div className="aus-hero-meter">
          <div>
            <b>{activePct}%</b>
            <span>active</span>
          </div>
          <i>
            <b style={{ width: `${activePct}%` }} />
          </i>
          <small>
            {active.toLocaleString("en-IN")} of {all.toLocaleString("en-IN")} accounts
          </small>
        </div>
        {segment === "sales" && (
          <Link href="/admin/sales?add=1" className="btn btn-gold">
            <Icon name="plus" size={15} /> Add Sales Member
          </Link>
        )}
      </section>

      <div className="aus-kpis">
        {kpis.map((k) => (
          <Link key={k.label} href={k.href} className={`aus-kpi${k.tone ? ` is-${k.tone}` : ""}${k.view !== null && k.view === view && !status ? " is-current" : ""}`} aria-current={k.view !== null && k.view === view && !status ? "true" : undefined}>
            <span className="aus-kpi-ic">
              <Icon name={k.icon} size={15} />
            </span>
            <span className="aus-kpi-label">{k.label}</span>
            <b className="aus-kpi-value">{k.value}</b>
          </Link>
        ))}
      </div>

      <section className="aus-panel">
        {/* One row: search, every filter (status included) and Export. */}
        <form method="get" action={meta.path} className="aus-bar">
          {view && <input type="hidden" name="view" value={view} />}
          <label className="aus-search">
            <Icon name="search" size={14} />
            <input name="q" defaultValue={q} placeholder={segment === "sales" ? "Name, username, mobile or code" : "Name, username or mobile"} aria-label={`Search ${meta.title}`} />
          </label>
          <FilterSelect name="status" label="Status" value={status ?? ""} options={STATUS_CHIPS.filter((c) => c.value)} />
          {segment !== "sales" && (
            <>
              {!geo.country && <FilterSelect name="country" label="Country" value={country ?? ""} options={COUNTRY_OPTIONS.map((c) => ({ value: c.code, label: c.label }))} />}
              {/* State and city follow the chosen country. */}
              {geoStates.length > 0 && <FilterSelect name="state" label="State" value={stateSel?.name ?? ""} options={geoStates.map((s) => ({ value: s.name, label: s.name }))} />}
              {geoCities.length > 0 && <FilterSelect name="city" label="City" value={citySel} options={geoCities.map((c) => ({ value: c, label: c }))} />}
              <FilterSelect name="featured" label="Featured" value={featuredOnly ? "1" : ""} options={[{ value: "1", label: "Featured only" }]} />
              <FilterSelect name="min_rating" label="Rating" value={params.min_rating ?? ""} options={[{ value: "3", label: "3★ and up" }, { value: "4", label: "4★ and up" }, { value: "4.5", label: "4.5★ and up" }]} />
              <FilterSelect name="min_completed" label="Completed" value={params.min_completed ?? ""} options={[{ value: "1", label: "1+ collaborations" }, { value: "5", label: "5+ collaborations" }, { value: "10", label: "10+ collaborations" }]} />
              {segment === "creators" && (
                <FilterSelect name="min_followers" label="Followers" value={params.min_followers ?? ""} options={[{ value: "1000", label: "1K+" }, { value: "10000", label: "10K+" }, { value: "100000", label: "100K+" }, { value: "1000000", label: "1M+" }]} />
              )}
              <FilterSelect name="sort" label="Sort" value={sort} options={SORTS[segment]} />
            </>
          )}
          <button type="submit" className="btn btn-secondary btn-sm">
            <Icon name="filter" size={13} /> Apply
          </button>
          {(filterActive || status || q) && (
            <Link href={view ? `${meta.path}?view=${view}` : meta.path} className="link text-xs">
              Clear
            </Link>
          )}
          <span className="aus-bar-right">
            <ExportCsvButton filename={`brandgills-${segment}.csv`} headers={csvHeaders} rows={csv} />
          </span>
        </form>

        {rows.length === 0 ? (
          <div className="aus-empty">
            <span>
              <Icon name={meta.icon} size={22} />
            </span>
            <b>No {meta.title.toLowerCase()} match</b>
            <small>Try a different search or status.</small>
          </div>
        ) : (
          <>
          <BulkUsersBar plans={plans} />
          <div className="aus-table-wrap">
            <table className="aus-table">
              <thead>
                <tr>
                  <th className="aus-pick" aria-label="Select" />
                  <th>{segment === "brands" ? "Business" : segment === "sales" ? "Member" : "Creator"}</th>
                  {segment === "creators" && (
                    <>
                      <th>Niche & location</th>
                      <th className="num">Followers</th>
                      <th>Membership</th>
                      <th className="num">Rating</th>
                      <th className="num">Done</th>
                    </>
                  )}
                  {segment === "brands" && (
                    <>
                      <th>Type & industry</th>
                      <th className="num">Campaigns</th>
                      <th className="num">Wallet</th>
                      <th className="num">Rating</th>
                      <th className="num">Done</th>
                    </>
                  )}
                  {segment === "sales" && (
                    <>
                      <th>Role</th>
                      <th>Referral code</th>
                      <th className="num">Customers</th>
                      <th className="num">Sales</th>
                      <th className="num">Commission</th>
                    </>
                  )}
                  <th>Status</th>
                  <th>Joined</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const pub = publicById.get(r.id) as { avatarUrl?: string | null; verified?: boolean } | undefined;
                  const name = displayName(r);
                  const s = salesById.get(r.id);
                  const niche = nicheById.get(r.id);
                  return (
                    <tr key={r.id}>
                      <td className="aus-pick">
                        {/* Tick boxes for bulk actions (BulkUsersBar). */}
                        <input
                          type="checkbox"
                          className="bub-box"
                          data-bulk=""
                          data-type={accountLabel(r)}
                          data-status={ACCOUNT_STATUS_LABEL[r.status]}
                          data-plan={r.membership_plan || "No plan"}
                          value={r.id}
                          aria-label={`Select ${name}`}
                        />
                      </td>
                      <td>
                        <Link href={`/admin/users/${r.id}`} className="aus-user">
                          <Avatar name={name} url={pub?.avatarUrl} square={segment === "brands"} />
                          <span>
                            <b>
                              {name}
                              {pub?.verified && (
                                <VerifiedBadge size={15} className="aus-vbadge" />
                              )}
                              {featured.has(r.id) && <FeaturedBadge rank={featured.get(r.id)?.rank} />}
                            </b>
                            <small>{emails.get(r.id) ?? (r.username ? `@${r.username}` : "")}</small>
                            {segment === "brands" && r.full_name && r.business_name && <small>Contact: {r.full_name}</small>}
                          </span>
                        </Link>
                      </td>

                      {segment === "creators" && (
                        <>
                          <td>
                            <div className="aus-tags">
                              {(niche?.categories ?? []).slice(0, 2).map((c) => (
                                <span key={c}>{c}</span>
                              ))}
                              {!niche?.categories?.length && <span className="is-empty">No niche</span>}
                            </div>
                            <small className="aus-sub">{niche?.location ?? "No city"}</small>
                          </td>
                          <td className="num">
                            <b>{followersById.get(r.id) ? fmtNumber(followersById.get(r.id)!) : "—"}</b>
                          </td>
                          <td>{r.membership_plan ? <span className="aus-plan">{r.membership_plan}</span> : <span className="aus-muted">Free</span>}</td>
                          {metrics && <PerfCells x={metricsFor(metrics, r.id)} />}
                        </>
                      )}

                      {segment === "brands" && (
                        <>
                          <td>
                            <span className="aus-type">{accountLabel(r)}</span>
                            <small className="aus-sub">{r.category ?? "No industry"}</small>
                          </td>
                          <td className="num">
                            <b>{campaignsById.get(r.id) ?? 0}</b>
                          </td>
                          <td className="num">{fmtAdmin(Number(r.wallet_balance ?? 0))}</td>
                          {metrics && <PerfCells x={metricsFor(metrics, r.id)} />}
                        </>
                      )}

                      {segment === "sales" && (
                        <>
                          <td>
                            {franchiseById.get(r.id) ? (
                              <span className="fr-badge">
                                <Icon name={franchiseById.get(r.id)?.kind === "state" ? "flag" : "globe"} size={11} /> {franchiseTitle(franchiseById.get(r.id) as FranchisePartner)}
                              </span>
                            ) : (
                              <span className="aus-muted">Sales member</span>
                            )}
                          </td>
                          <td>{r.referral_code ? <code className="aus-code">{r.referral_code}</code> : <span className="aus-muted">—</span>}</td>
                          <td className="num">
                            <b>{s?.customers ?? 0}</b>
                          </td>
                          <td className="num">
                            <b>{s?.sales ?? 0}</b>
                            <small className="aus-sub">{fmtAdmin(s?.amount ?? 0)}</small>
                          </td>
                          <td className="num">
                            <b className="aus-gold">{fmtAdmin(s?.commission ?? 0)}</b>
                            <small className="aus-sub">{r.sales_commission_pct != null ? `${r.sales_commission_pct}% rate` : "Default rate"}</small>
                          </td>
                        </>
                      )}

                      <td>
                        <StatusBadge tone={ACCOUNT_STATUS_TONE[r.status]}>{ACCOUNT_STATUS_LABEL[r.status]}</StatusBadge>
                      </td>
                      <td className="aus-date">{fmtDate(r.created_at)}</td>
                      <td>
                        <Link href={`/admin/users/${r.id}`} className="aus-manage">
                          Manage <Icon name="chevronRight" size={11} />
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          </>
        )}
        <Pagination basePath={meta.path} values={params} page={page} pageSize={PAGE_SIZE} total={total} />
      </section>
    </div>
  );
}
