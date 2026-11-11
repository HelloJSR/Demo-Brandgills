import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { Icon, type IconName } from "@/components/icons/Icon";
import { ExportCsvButton } from "@/components/ui/ExportCsvButton";
import { DateRangeFilter } from "@/components/admin/DateRangeFilter";
import { AreaChart, BarChart, Donut, HBarList } from "@/components/admin/AdminCharts";
import { DualLineChart, FunnelBars } from "@/components/admin/ReportCharts";
import { PersonCell } from "@/components/ui/cells";
import { StatusBadge } from "@/components/admin/AdminUi";
import { ACCOUNT_STATUS_LABEL, ACCOUNT_STATUS_TONE, displayName, getEmailsMap, humanize } from "@/lib/admin/data";
import { getLocationScope, type LocationScope } from "@/lib/admin/location";
import { OWNER_JOIN, geoCols, geoPeople, geoWhere } from "@/lib/admin/geo-scope";
import { countryName } from "@/lib/geo-regions";
import { fmtDate } from "@/lib/format";
import { COLLAB_STAGES, COLLAB_STAGE_LABEL, type AccountStatus, type CollabStage } from "@brandgills/shared";
import { getAdminMoney } from "@/lib/admin/money";

// The Reports dashboard: headline numbers against the previous period, the
// revenue / sign-up trend, campaign and collaboration breakdowns, who joined,
// where revenue comes from, where users are, and a few quick ratios. Every
// number comes from the platform's own records for the chosen dates.

const DAY = 86_400_000;
const ymd = (d: Date) => d.toISOString().slice(0, 10);
const addDays = (d: Date, n: number) => new Date(d.getTime() + n * DAY);
const dayStart = (s: string) => new Date(`${s}T00:00:00.000Z`);

type Q<T> = PromiseLike<{ data: T[] | null }>;
const rows = <T,>(q: unknown) => (q as Q<T>).then((r) => r.data ?? []);

interface Revenue {
  creatorFee: { fee: number; at: string }[];
  brandFee: { amount: number; type: string; at: string }[];
  withdrawalFee: { fee: number; at: string }[];
  credits: { price: number; at: string }[];
  memberships: { price: number; at: string }[];
}

async function loadRevenue(supabase: Awaited<ReturnType<typeof createClient>>, fromIso: string, toIso: string, geo: LocationScope): Promise<Revenue> {
  const own = <Q,>(q: Q) => geoWhere(q, geo, "profiles.country", "profile_id");
  const between = <T extends { gte: (c: string, v: string) => T; lte: (c: string, v: string) => T }>(q: T) => q.gte("created_at", fromIso).lte("created_at", toIso);
  const [creator, brand, withdrawal, credits, memberships] = await Promise.all([
    rows<{ platform_fee: number | null; created_at: string }>(own(between(supabase.from("wallet_transactions").select(geoCols("platform_fee, created_at", OWNER_JOIN, geo)).eq("type", "collaboration_payout")).limit(20000))),
    rows<{ amount: number; type: string; created_at: string }>(own(between(supabase.from("wallet_transactions").select(geoCols("amount, type, created_at", OWNER_JOIN, geo)).in("type", ["brand_platform_fee", "brand_fee_refund"])).limit(20000))),
    rows<{ platform_fee: number | null; created_at: string }>(own(between(supabase.from("wallet_transactions").select(geoCols("platform_fee, created_at", OWNER_JOIN, geo)).eq("type", "withdrawal").gt("platform_fee", 0)).limit(20000))),
    rows<{ price_inr: number | null; created_at: string }>(own(between(supabase.from("credit_transactions").select(geoCols("price_inr, created_at", OWNER_JOIN, geo)).eq("type", "credit_purchase")).limit(20000))),
    rows<{ price_inr: number | null; created_at: string }>(own(between(supabase.from("membership_subscriptions").select(geoCols("price_inr, created_at", OWNER_JOIN, geo))).limit(20000))),
  ]);
  return {
    creatorFee: creator.map((r) => ({ fee: Number(r.platform_fee ?? 0), at: r.created_at })),
    brandFee: brand.map((r) => ({ amount: Number(r.amount), type: r.type, at: r.created_at })),
    withdrawalFee: withdrawal.map((r) => ({ fee: Number(r.platform_fee ?? 0), at: r.created_at })),
    credits: credits.map((r) => ({ price: Number(r.price_inr ?? 0), at: r.created_at })),
    memberships: memberships.map((r) => ({ price: Number(r.price_inr ?? 0), at: r.created_at })),
  };
}

const sumOf = <T,>(list: T[], f: (r: T) => number) => list.reduce((s, r) => s + f(r), 0);
const brandNet = (r: Revenue) => sumOf(r.brandFee, (x) => (x.type === "brand_platform_fee" ? x.amount : -x.amount));
const revenueTotal = (r: Revenue) => sumOf(r.creatorFee, (x) => x.fee) + brandNet(r) + sumOf(r.withdrawalFee, (x) => x.fee) + sumOf(r.credits, (x) => x.price) + sumOf(r.memberships, (x) => x.price);

function delta(cur: number, prev: number): { text: string; up: boolean | null } {
  if (prev === 0) return cur === 0 ? { text: "No change", up: null } : { text: "New", up: true };
  const pct = ((cur - prev) / prev) * 100;
  return { text: `${Math.abs(pct) >= 10 ? Math.round(Math.abs(pct)) : Math.round(Math.abs(pct) * 10) / 10}%`, up: pct === 0 ? null : pct > 0 };
}

export async function ReportsDashboard({ from, to, range }: { from: string; to: string; range?: string }) {
  const { fmtAdmin, toAdmin, ADMIN_CURRENCY_CODE, moneyIcon } = await getAdminMoney();
  const supabase = await createClient();
  const geo = await getLocationScope();
  const start = dayStart(from);
  const end = new Date(dayStart(to).getTime() + DAY - 1);
  const days = Math.max(1, Math.round((end.getTime() - start.getTime() + 1) / DAY));
  const prevEnd = new Date(start.getTime() - 1);
  const prevStart = new Date(start.getTime() - days * DAY);
  const fromIso = start.toISOString();
  const toIso = end.toISOString();
  const prevFromIso = prevStart.toISOString();
  const prevToIso = prevEnd.toISOString();

  const between = <T extends { gte: (c: string, v: string) => T; lte: (c: string, v: string) => T }>(q: T, a = fromIso, b = toIso) => q.gte("created_at", a).lte("created_at", b);
  const countOf = (q: PromiseLike<{ count: number | null }>) => q.then((r) => r.count ?? 0);

  const [rev, prevRev, users, totalUsers, prevUsers, campaigns, prevCampaigns, collabs, prevCollabs, activeCollabs, reviews] = await Promise.all([
    loadRevenue(supabase, fromIso, toIso, geo),
    loadRevenue(supabase, prevFromIso, prevToIso, geo),
    rows<{ id: string; full_name: string | null; business_name: string | null; username: string | null; account_type: string; status: string; country: string | null; created_at: string }>(
      geoPeople(between(supabase.from("profiles").select("id, full_name, business_name, username, account_type, status, country, created_at")).order("created_at", { ascending: false }).limit(20000), geo),
    ),
    countOf(geoPeople(supabase.from("profiles").select("id", { count: "exact", head: true }), geo)),
    countOf(geoPeople(between(supabase.from("profiles").select("id", { count: "exact", head: true }), prevFromIso, prevToIso), geo)),
    rows<{ id: string; title: string; status: string; campaign_type: string; budget: number | null; created_at: string }>(
      geoWhere(between(supabase.from("campaigns").select(geoCols("id, title, status, campaign_type, budget, created_at", OWNER_JOIN, geo))).limit(20000), geo, "profiles.country", "brand_id"),
    ),
    countOf(geoWhere(between(supabase.from("campaigns").select(geoCols("id", OWNER_JOIN, geo), { count: "exact", head: true }), prevFromIso, prevToIso), geo, "profiles.country", "brand_id")),
    rows<{ stage: CollabStage; amount: number | null; created_at: string }>(geoWhere(between(supabase.from("collaborations").select(geoCols("stage, amount, created_at", "brand:profiles!brand_id!inner(country)", geo))).limit(20000), geo, "brand.country", "brand_id")),
    countOf(geoWhere(between(supabase.from("collaborations").select(geoCols("id", "brand:profiles!brand_id!inner(country)", geo), { count: "exact", head: true }), prevFromIso, prevToIso), geo, "brand.country", "brand_id")),
    countOf(geoWhere(supabase.from("collaborations").select(geoCols("id", "brand:profiles!brand_id!inner(country)", geo), { count: "exact", head: true }).not("stage", "in", "(completion,payment,rating,cancelled,declined)"), geo, "brand.country", "brand_id")),
    rows<{ rating: number }>(geoWhere(between(supabase.from("reviews").select(geoCols("rating", "reviewee:profiles!reviewee_id!inner(country)", geo))).limit(20000), geo, "reviewee.country", "reviewee_id")),
  ]);

  // Applications per campaign (for "Top campaigns").
  const campaignIds = campaigns.map((c) => c.id).slice(0, 1000);
  const applications = campaignIds.length
    ? await rows<{ campaign_id: string; status: string }>(supabase.from("campaign_applications").select("campaign_id, status").in("campaign_id", campaignIds).limit(20000))
    : [];

  // ---- headline numbers ----------------------------------------------------------
  const revenue = revenueTotal(rev);
  const revenuePrev = revenueTotal(prevRev);
  const kpis: { label: string; value: string; icon: IconName; tone: string; d: ReturnType<typeof delta>; note?: string }[] = [
    { label: "Platform Revenue", value: fmtAdmin(revenue), icon: moneyIcon, tone: "green", d: delta(revenue, revenuePrev) },
    { label: "Total Users", value: totalUsers.toLocaleString("en-IN"), icon: "users", tone: "blue", d: delta(users.length, prevUsers), note: `${users.length.toLocaleString("en-IN")} joined in this period` },
    { label: "Campaigns", value: campaigns.length.toLocaleString("en-IN"), icon: "campaigns", tone: "gold", d: delta(campaigns.length, prevCampaigns), note: "Created in this period" },
    { label: "Active Collaborations", value: activeCollabs.toLocaleString("en-IN"), icon: "collab", tone: "violet", d: delta(collabs.length, prevCollabs), note: `${collabs.length.toLocaleString("en-IN")} started in this period` },
  ];

  // ---- time buckets ----------------------------------------------------------------
  const grain = days <= 31 ? 1 : days <= 92 ? 7 : 30;
  const bucketCount = Math.ceil(days / grain);
  const bucketOf = (iso: string) => Math.min(bucketCount - 1, Math.max(0, Math.floor((new Date(iso).getTime() - start.getTime()) / (grain * DAY))));
  const labels = Array.from({ length: bucketCount }, (_, i) => addDays(start, i * grain).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }));
  const series = (items: { at: string; v: number }[]) => {
    const out = new Array<number>(bucketCount).fill(0);
    for (const it of items) out[bucketOf(it.at)] += it.v;
    return out;
  };
  const revenueByBucket = series([
    ...rev.creatorFee.map((r) => ({ at: r.at, v: r.fee })),
    ...rev.brandFee.map((r) => ({ at: r.at, v: r.type === "brand_platform_fee" ? r.amount : -r.amount })),
    ...rev.withdrawalFee.map((r) => ({ at: r.at, v: r.fee })),
    ...rev.credits.map((r) => ({ at: r.at, v: r.price })),
    ...rev.memberships.map((r) => ({ at: r.at, v: r.price })),
  ]).map((v) => Math.round(toAdmin(v)));
  const signupsByBucket = series(users.map((u) => ({ at: u.created_at, v: 1 })));

  // ---- campaign performance (by type) ----------------------------------------------------
  const typeCounts = new Map<string, { created: number; live: number; completed: number }>();
  for (const c of campaigns) {
    const t = typeCounts.get(c.campaign_type) ?? { created: 0, live: 0, completed: 0 };
    t.created += 1;
    if (["published", "applications_open", "creator_selection", "negotiation", "agreement_pending", "in_progress", "content_review"].includes(c.status)) t.live += 1;
    if (c.status === "completed") t.completed += 1;
    typeCounts.set(c.campaign_type, t);
  }
  const typeRows = [...typeCounts.entries()].sort((a, b) => b[1].created - a[1].created).slice(0, 5);

  // ---- collaboration funnel -----------------------------------------------------------------
  const stageCount = new Map<string, number>();
  for (const c of collabs) stageCount.set(c.stage, (stageCount.get(c.stage) ?? 0) + 1);
  const FUNNEL_COLORS = ["#d9a856", "#f4c15d", "#b9bbc0", "#8e9096", "#6b6d73", "#9b702c", "#4a4c52"];
  const funnel = COLLAB_STAGES.filter((s) => s !== "cancelled" && s !== "declined" && (stageCount.get(s) ?? 0) > 0)
    .slice(0, 7)
    .map((s, i) => ({ label: COLLAB_STAGE_LABEL[s as CollabStage] ?? humanize(s), value: stageCount.get(s) ?? 0, color: FUNNEL_COLORS[i % FUNNEL_COLORS.length] }));

  // ---- top campaigns -------------------------------------------------------------------------
  const appsBy = new Map<string, { total: number; selected: number }>();
  for (const a of applications) {
    const r = appsBy.get(a.campaign_id) ?? { total: 0, selected: 0 };
    r.total += 1;
    if (a.status === "selected") r.selected += 1;
    appsBy.set(a.campaign_id, r);
  }
  const topCampaigns = [...campaigns]
    .map((c) => ({ ...c, apps: appsBy.get(c.id)?.total ?? 0, selected: appsBy.get(c.id)?.selected ?? 0 }))
    .sort((a, b) => b.apps - a.apps || Number(b.budget ?? 0) - Number(a.budget ?? 0))
    .slice(0, 5);

  // ---- recent registrations ---------------------------------------------------------------------
  const recent = users.slice(0, 5);
  const emails = await getEmailsMap(recent.map((u) => u.id));

  // ---- revenue by source / region / quick stats --------------------------------------------------
  const sources = [
    { label: "Creator fee", value: sumOf(rev.creatorFee, (x) => x.fee), color: "#3b82f6" },
    { label: "Brand fee", value: brandNet(rev), color: "#14b8a6" },
    { label: "Credit packs", value: sumOf(rev.credits, (x) => x.price), color: "#e0a019" },
    { label: "Memberships", value: sumOf(rev.memberships, (x) => x.price), color: "#8b5cf6" },
    { label: "Withdrawal fees", value: sumOf(rev.withdrawalFee, (x) => x.fee), color: "#22c55e" },
  ].map((s) => ({ ...s, value: Math.max(0, Math.round(toAdmin(s.value))) }));

  const byCountry = new Map<string, number>();
  for (const u of users) byCountry.set(u.country ?? "—", (byCountry.get(u.country ?? "—") ?? 0) + 1);
  const regionRows = [...byCountry.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([code, n]) => ({ label: code === "—" ? "Not set" : countryName(code), value: n }));

  const withAmount = collabs.filter((c) => Number(c.amount) > 0);
  const avgDeal = withAmount.length ? sumOf(withAmount, (c) => Number(c.amount)) / withAmount.length : 0;
  const finished = collabs.filter((c) => ["payment", "completion", "rating"].includes(c.stage)).length;
  const closed = collabs.filter((c) => ["payment", "completion", "rating", "cancelled", "declined"].includes(c.stage)).length;
  const cancelled = collabs.filter((c) => ["cancelled", "declined"].includes(c.stage)).length;
  const avgRating = reviews.length ? sumOf(reviews, (r) => Number(r.rating)) / reviews.length : 0;
  const quick: { label: string; value: string; note: string; icon: IconName; tone: string }[] = [
    { label: "Avg. Deal Value", value: withAmount.length ? fmtAdmin(avgDeal) : "—", note: `${withAmount.length} priced collaborations`, icon: "wallet", tone: "blue" },
    { label: "Completion Rate", value: closed ? `${Math.round((finished / closed) * 100)}%` : "—", note: `${finished} of ${closed} closed deals`, icon: "checkCircle", tone: "gold" },
    { label: "Cancellation Rate", value: collabs.length ? `${Math.round((cancelled / collabs.length) * 100)}%` : "—", note: `${cancelled} of ${collabs.length} started`, icon: "close", tone: "red" },
    { label: "Avg. Rating", value: reviews.length ? avgRating.toFixed(1) : "—", note: `${reviews.length} review${reviews.length === 1 ? "" : "s"}`, icon: "star", tone: "violet" },
  ];

  const presets: { label: string; from: string; to: string }[] = (() => {
    const today = ymd(new Date());
    const t = dayStart(today);
    return [
      { label: "Today", from: today, to: today },
      { label: "7 Days", from: ymd(addDays(t, -6)), to: today },
      { label: "30 Days", from: ymd(addDays(t, -29)), to: today },
      { label: "This Month", from: `${today.slice(0, 8)}01`, to: today },
    ];
  })();
  const suffix = `${from}_to_${to}`;
  const periodLabel = `${fmtDate(start)} – ${fmtDate(end)}`;
  const money = (n: number) => `${ADMIN_CURRENCY_CODE} ${n.toLocaleString("en-IN")}`;

  return (
    <div className="rp">
      <header className="rp-head">
        <div>
          <h2>Reports Dashboard</h2>
          <p>Track performance, monitor activity and get insights across your platform.</p>
        </div>
        <form method="get" action="/admin/reports" className="rp-range">
          <DateRangeFilter key={`${from}|${to}|${range ?? ""}`} from={from} to={to} range={range} />
          <div className="rp-presets" role="group" aria-label="Quick ranges">
            {presets.map((p) => (
              <Link key={p.label} href={`/admin/reports?from=${p.from}&to=${p.to}`} className={p.from === from && p.to === to ? "on" : undefined}>
                {p.label}
              </Link>
            ))}
          </div>
          <button type="submit" className="btn btn-gold btn-sm">
            Apply
          </button>
        </form>
      </header>

      <div className="rp-kpis">
        {kpis.map((k) => (
          <div className={`rp-kpi tone-${k.tone}`} key={k.label}>
            <span className="rp-kpi-icon">
              <Icon name={k.icon} size={22} />
            </span>
            <div>
              <small>{k.label}</small>
              <b>{k.value}</b>
              <em className={k.d.up === null ? "flat" : k.d.up ? "up" : "down"}>
                {k.d.up === null ? "—" : k.d.up ? "↑" : "↓"} {k.d.text} <span>vs previous {days} day{days === 1 ? "" : "s"}</span>
              </em>
              {k.note && <span className="rp-kpi-note">{k.note}</span>}
            </div>
          </div>
        ))}
      </div>

      <div className="rp-row rp-row-a">
        <section className="rp-card">
          <div className="rp-card-head">
            <h3>Revenue &amp; Activity Trend</h3>
            <ExportCsvButton filename={`revenue_trend_${suffix}.csv`} headers={["Period", `Revenue (${ADMIN_CURRENCY_CODE})`, "New users"]} rows={labels.map((l, i) => [l, revenueByBucket[i], signupsByBucket[i]])} />
          </div>
          <DualLineChart
            label="Platform revenue and new users over time"
            labels={labels}
            series={[
              { label: "Revenue", color: "#14d9a3", values: revenueByBucket },
              { label: "New users", color: "#4f8bff", values: signupsByBucket },
            ]}
            leftFormat={(n) => (n >= 1000 ? `${Math.round(n / 100) / 10}K` : String(Math.round(n)))}
          />
        </section>
        <section className="rp-card">
          <div className="rp-card-head">
            <h3>Campaign Performance</h3>
            <ExportCsvButton filename={`campaign_types_${suffix}.csv`} headers={["Type", "Created", "Live", "Completed"]} rows={typeRows.map(([t, v]) => [humanize(t), v.created, v.live, v.completed])} />
          </div>
          {typeRows.length === 0 ? (
            <div className="text-sm text-muted">No campaigns in this period.</div>
          ) : (
            <BarChart
              label="Campaigns by type"
              data={typeRows.map(([t, v]) => ({ label: humanize(t), values: [v.created, v.live, v.completed] }))}
              series={[
                { label: "Created", color: "#3b82f6" },
                { label: "Live", color: "#14b8a6" },
                { label: "Completed", color: "#e0a019" },
              ]}
            />
          )}
        </section>
        <section className="rp-card">
          <div className="rp-card-head">
            <h3>Collaboration Stage Funnel</h3>
            <ExportCsvButton filename={`collab_funnel_${suffix}.csv`} headers={["Stage", "Collaborations"]} rows={funnel.map((f) => [f.label, f.value])} />
          </div>
          <FunnelBars rows={funnel} />
        </section>
      </div>

      <div className="rp-row rp-row-b">
        <section className="rp-card">
          <div className="rp-card-head">
            <h3>User Registration Trend</h3>
            <ExportCsvButton filename={`registrations_${suffix}.csv`} headers={["Period", "New users"]} rows={labels.map((l, i) => [l, signupsByBucket[i]])} />
          </div>
          <AreaChart data={labels.map((l, i) => ({ label: l, count: signupsByBucket[i] }))} label="New users" />
        </section>
        <section className="rp-card">
          <div className="rp-card-head">
            <h3>Top Campaigns by Performance</h3>
            <ExportCsvButton filename={`top_campaigns_${suffix}.csv`} headers={["Campaign", "Applications", "Selected", "Budget", "Status"]} rows={topCampaigns.map((c) => [c.title, c.apps, c.selected, fmtAdmin(Number(c.budget ?? 0)), humanize(c.status)])} />
          </div>
          <table className="rp-table">
            <thead>
              <tr>
                <th>#</th>
                <th>Campaign</th>
                <th className="n">Applied</th>
                <th className="n">Selected</th>
                <th className="n">Budget</th>
              </tr>
            </thead>
            <tbody>
              {topCampaigns.length === 0 ? (
                <tr>
                  <td colSpan={5} className="rp-empty">
                    No campaigns in this period.
                  </td>
                </tr>
              ) : (
                topCampaigns.map((c, i) => (
                  <tr key={c.id}>
                    <td>{i + 1}</td>
                    <td>
                      <Link href={`/admin/campaigns/${c.id}`} className="rp-link">
                        {c.title}
                      </Link>
                    </td>
                    <td className="n">{c.apps}</td>
                    <td className="n">{c.selected}</td>
                    <td className="n">{fmtAdmin(Number(c.budget ?? 0))}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </section>
        <section className="rp-card">
          <div className="rp-card-head">
            <h3>Recent User Registrations</h3>
            <ExportCsvButton
              filename={`recent_users_${suffix}.csv`}
              headers={["Name", "Email", "Registered on", "Status"]}
              rows={recent.map((u) => [displayName(u), emails.get(u.id) ?? "", fmtDate(u.created_at), ACCOUNT_STATUS_LABEL[u.status as AccountStatus] ?? u.status])}
            />
          </div>
          <table className="rp-table">
            <thead>
              <tr>
                <th>User</th>
                <th>Registered</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {recent.length === 0 ? (
                <tr>
                  <td colSpan={3} className="rp-empty">
                    Nobody registered in this period.
                  </td>
                </tr>
              ) : (
                recent.map((u) => (
                  <tr key={u.id}>
                    <td>
                      <PersonCell name={displayName(u)} sub={emails.get(u.id) ?? humanize(u.account_type)} href={`/admin/users/${u.id}`} />
                    </td>
                    <td className="nowrap">{fmtDate(u.created_at)}</td>
                    <td>
                      <StatusBadge tone={ACCOUNT_STATUS_TONE[u.status as AccountStatus] ?? "neutral"}>{ACCOUNT_STATUS_LABEL[u.status as AccountStatus] ?? u.status}</StatusBadge>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </section>
      </div>

      <div className="rp-row rp-row-c">
        <section className="rp-card">
          <div className="rp-card-head">
            <h3>Revenue by Source</h3>
            <ExportCsvButton filename={`revenue_sources_${suffix}.csv`} headers={["Source", `Amount (${ADMIN_CURRENCY_CODE})`]} rows={sources.map((s) => [s.label, s.value])} />
          </div>
          {sources.every((s) => s.value === 0) ? <div className="text-sm text-muted">No revenue in this period.</div> : <Donut segments={sources.filter((s) => s.value > 0)} centerLabel={`Total ${ADMIN_CURRENCY_CODE}`} />}
        </section>
        <section className="rp-card">
          <div className="rp-card-head">
            <h3>Activity by Region</h3>
            <ExportCsvButton filename={`users_by_country_${suffix}.csv`} headers={["Country", "New users"]} rows={regionRows.map((r) => [r.label, r.value])} />
          </div>
          <HBarList rows={regionRows} />
        </section>
        <section className="rp-card">
          <div className="rp-card-head">
            <h3>Quick Stats</h3>
          </div>
          <div className="rp-quick">
            {quick.map((q) => (
              <div key={q.label} className={`tone-${q.tone}`}>
                <span className="rp-quick-icon">
                  <Icon name={q.icon} size={18} />
                </span>
                <div>
                  <small>{q.label}</small>
                  <b>{q.value}</b>
                  <em>{q.note}</em>
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>
      <p className="rp-foot">
        Showing {periodLabel} ({days} day{days === 1 ? "" : "s"}); the arrows compare with the {days} day{days === 1 ? "" : "s"} before. Amounts in {ADMIN_CURRENCY_CODE}. Revenue = creator fee + brand fee + credit packs + memberships + withdrawal fees ({money(Math.round(toAdmin(revenue)))}).
      </p>
    </div>
  );
}
