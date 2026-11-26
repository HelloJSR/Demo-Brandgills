import Link from "next/link";
import { requireRole } from "@/lib/auth/require-role";
import { commissionStatusLabel, getSalesContext, isLive, monthlySeries, salesSummary, scopeSalesContext, scopeSalesDates } from "@/lib/sales-portal";
import { FilterBar } from "@/components/admin/AdminUi";
import { dateRange } from "@/lib/admin/data";
import { getSalesLocation } from "@/lib/admin/location";
import { countryName, parseLocation } from "@/lib/geo-regions";
import { AreaChart, Donut } from "@/components/admin/AdminCharts";
import { StatusBadge } from "@/components/admin/AdminUi";
import { DataTable } from "@/components/ui/DataTable";
import { DetailList, DetailSection } from "@/components/ui/DrawerRow";
import { ReferralLinkCard } from "@/components/sales/ReferralLinkCard";
import { Icon, type IconName } from "@/components/icons/Icon";
import { fmtCurrencyLocalized, inrToLocal } from "@/lib/currency";
import { fmtDate, fmtRelativeTime } from "@/lib/format";
import { FRANCHISE_LABEL, isFranchiseSale, saleKindLabel } from "@brandgills/shared";
import { getPlatformSettings } from "@/lib/platform-settings";
import { REPEAT_SALE_MARKERS, salesActivityFor } from "@/lib/sales-activity";

const STATUS_TONE: Record<string, string> = { pending: "warning", approved: "info", paid: "success", rejected: "danger", cancelled: "neutral" };

export default async function SalesDashboardPage({ searchParams }: { searchParams: Promise<{ from?: string; to?: string; range?: string }> }) {
  const me = await requireRole("sales");
  const params = await searchParams;
  const location = await getSalesLocation();
  const fullCtx = await getSalesContext(me);
  const placeCtx = scopeSalesContext(fullCtx, location);
  // On-site sales the member reported that the admin hasn't checked yet (Sales → Report On-site Sale).
  const inReview = fullCtx.sales.filter((x) => x.level === 0 && x.source === "onsite" && x.status === "pending" && !x.recurring_parent_id);
  // On-site clients the admin marked expired in the last 30 days.
  const recentlyExpired = fullCtx.sales.filter((x) => x.level === 0 && x.source === "onsite" && !!x.expired_at && Date.now() - new Date(x.expired_at).getTime() < 30 * 86_400_000);
  // The custom date filter narrows every number and list; the monthly target stays this month's.
  const { fromIso, toIso } = dateRange(params.from, params.to);
  const ctx = scopeSalesDates(placeCtx, fromIso, toIso);
  const s = salesSummary(ctx);
  const monthTarget = salesSummary(placeCtx);
  // Recurring income: renewals of clients they brought in, and recurring on-site months.
  const settings = await getPlatformSettings();
  const activity = await salesActivityFor(me.id, settings);
  const recurringPct = Number(settings.sales.recurring_commission_pct) || 0;
  const recurringRows = ctx.sales.filter((x) => x.level === 0 && isLive(x) && REPEAT_SALE_MARKERS.some((m) => String(x.item_label ?? "").includes(m)));
  const recurringMonth = recurringRows.filter((x) => x.created_at.slice(0, 7) === new Date().toISOString().slice(0, 7)).reduce((n, x) => n + Number(x.commission_amount ?? 0), 0);
  const recurringAll = recurringRows.reduce((n, x) => n + Number(x.commission_amount ?? 0), 0);
  // Money in the currency of the country picked at the top (else the member's own).
  const cc = location?.country || me.country;
  const money = (n: number | null) => (n == null ? "—" : fmtCurrencyLocalized(n, cc));
  const series = monthlySeries(ctx, 6);
  const firstName = (me.full_name || "there").split(" ")[0];
  const today = new Date().toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });

  const kpis: { label: string; value: string; note: string; icon: IconName }[] = [
    { label: "Referral sign-ups", value: String(s.referrals), note: `${s.leads} lead${s.leads === 1 ? "" : "s"} yet to buy`, icon: "users" },
    { label: "Confirmed sales", value: String(s.confirmed), note: `${s.cancelled} cancelled · ${s.conversion != null ? `${s.conversion}% conversion` : "no sign-ups yet"}`, icon: "checkCircle" },
    { label: "Sales revenue", value: money(s.revenue), note: `This month ${money(s.monthRevenue)}`, icon: "trendUp" },
    { label: "Commission earned", value: money(s.earned), note: `${money(s.teamEarned)} from your team${ctx.franchise ? ` · ${money(s.franchiseEarned)} franchise` : ""}`, icon: "coin" },
  ];
  const stats: { label: string; value: string; icon: IconName }[] = [
    { label: "Pending", value: money(s.pending), icon: "clock" },
    { label: "Completed", value: money(s.approved), icon: "checkCircle" },
    { label: "Paid", value: money(s.paid), icon: "wallet" },
    { label: "Rejected", value: money(s.rejected), icon: "close" },
    { label: "Team size", value: String(ctx.team.length), icon: "sales" },
  ];

  // A Franchise Partner's earnings on the other sales in their state or country.
  const monthKey = new Date().toISOString().slice(0, 7);
  const franchiseRows = ctx.sales.filter((x) => isFranchiseSale(x) && isLive(x));
  const franchiseMonthRows = franchiseRows.filter((x) => x.created_at.slice(0, 7) === monthKey);
  const franchiseArea = ctx.franchise ? (ctx.franchise.kind === "state" && ctx.franchise.state ? `${ctx.franchise.state}, ${countryName(ctx.franchise.country)}` : countryName(ctx.franchise.country)) : null;

  const clients = ctx.customers.slice(0, 6);
  const byType = (t: string) => ctx.sales.filter((x) => x.level === 0 && isLive(x) && x.item_type === t).length;
  const recent = ctx.sales.slice(0, 6);
  const teamTop = ctx.team
    .filter((m) => m.depth === 1)
    .map((m) => ({ ...m, revenue: ctx.teamSales.filter((x) => x.sales_id === m.id && isLive(x)).reduce((a, b) => a + Number(b.sale_amount), 0) }))
    .sort((a, b) => b.revenue - a.revenue)
    .slice(0, 5);

  // With a place picked in the top bar: its customers, split by state (or by city once a state is picked).
  const place = location ? [location.city, location.state, countryName(location.country)].filter(Boolean).join(", ") : null;
  const areas = (() => {
    if (!location) return [];
    const groups = new Map<string, { name: string; customers: number; buyers: number; revenue: number }>();
    for (const c of [...ctx.customers, ...ctx.networkCustomers]) {
      const region = parseLocation(c.place);
      const name = (location.state ? region.city : region.state) || "Not specified";
      const g = groups.get(name) ?? { name, customers: 0, buyers: 0, revenue: 0 };
      g.customers++;
      if (c.purchases > 0) g.buyers++;
      g.revenue += c.revenue;
      groups.set(name, g);
    }
    return Array.from(groups.values()).sort((a, b) => b.customers - a.customers || b.revenue - a.revenue);
  })();

  return (
    <div className="adm-dash">
      <section className="adm-hero">
        <div className="adm-hero-main">
          <div className="adm-hero-eyebrow">
            <span className="adm-live-dot" /> Sales overview · {today}
            {place && <> · {place}</>}
          </div>
          <h2>Welcome back, {firstName}</h2>
          <p>
            {monthTarget.target ? (
              <>
                <b>{monthTarget.targetPct}%</b> of this month&apos;s target ({money(monthTarget.target)}) reached
              </>
            ) : (
              <>No target set for this month yet</>
            )}
            {" · "}
            <b>{money(s.pending + s.approved)}</b> commission awaiting payout
          </p>
          {monthTarget.target ? (
            <div className="sp-target-bar" aria-label="Monthly target progress">
              <span style={{ width: `${Math.min(100, monthTarget.targetPct ?? 0)}%` }} />
            </div>
          ) : null}
        </div>
        <div className="adm-hero-actions">
          <Link href="/sales/team?add=1" className="btn btn-secondary">
            <Icon name="users" size={15} /> Add sales agent
          </Link>
          <Link href="/sales/record" className="btn btn-secondary">
            <Icon name="plus" size={15} /> Report on-site sale
          </Link>
          <Link href="/sales/referral" className="btn btn-gold">
            <Icon name="qr" size={15} /> Share referral link
          </Link>
        </div>
      </section>

      <div className="card" style={{ margin: "16px 0" }}>
        <FilterBar basePath="/sales/dashboard" values={params} dates right={<span className="text-xs text-muted">{fromIso || toIso ? "Numbers and lists for the dates picked" : "Showing all time"}</span>} />
      </div>

      {(inReview.length > 0 || recentlyExpired.length > 0) && (
        <section className="adm-panel sp-review">
          <div className="sp-recurring-head">
            <span className="sp-recurring-ic">
              <Icon name="clock" size={16} />
            </span>
            <div>
              <b>On-site sales</b>
              <span>
                {inReview.length > 0
                  ? `${inReview.length} sale${inReview.length === 1 ? " is" : "s are"} pending review. BrandGills checks each order against its invoice; once approved, the client moves to My Clients.`
                  : "Nothing waiting for review."}
              </span>
            </div>
            <Link href="/sales/commissions?source=onsite" className="btn btn-secondary btn-sm">
              See all <Icon name="chevronRight" size={12} />
            </Link>
          </div>
          <ul className="sp-review-list">
            {inReview.slice(0, 5).map((x) => (
              <li key={x.id}>
                <div>
                  <b>{x.customer_name || "Client"}</b>
                  <small>
                    {x.item_label} · reported {fmtDate(x.created_at)}
                  </small>
                </div>
                <span className="sp-review-amt">{money(Number(x.sale_amount))}</span>
                <StatusBadge tone="warning">Pending review</StatusBadge>
              </li>
            ))}
            {recentlyExpired.slice(0, 3).map((x) => (
              <li key={x.id}>
                <div>
                  <b>{x.customer_name || "Client"}</b>
                  <small>
                    {String(x.item_label).replace(/ \(recurring month \d+\)$/, "")} · expired {fmtDate(x.expired_at as string)}, commission stopped
                  </small>
                </div>
                <span className="sp-review-amt">{money(Number(x.sale_amount))}</span>
                <StatusBadge tone="danger">Expired</StatusBadge>
              </li>
            ))}
          </ul>
        </section>
      )}

      {recurringPct > 0 && (
        <section className="adm-panel sp-recurring">
          <div className="sp-recurring-head">
            <span className="sp-recurring-ic">
              <Icon name="refresh" size={16} />
            </span>
            <div>
              <b>Recurring commission · {recurringPct}% every month</b>
              <span>
                Each time a client you brought in renews their monthly or yearly plan, and each month of a recurring on-site sale, you earn {recurringPct}% of it
                {activity.ruleOn ? `, as long as you make a new direct sale every ${activity.windowDays} days${activity.minInr ? ` (at least ${money(activity.minInr)})` : ""}` : ""}.
              </span>
            </div>
            {activity.ruleOn && <span className={`badge badge-${activity.active ? "success" : "danger"}`}>{activity.active ? "Active" : "Inactive"}</span>}
          </div>
          <div className="sp-recurring-stats">
            <div>
              <small>This month</small>
              <b>{money(recurringMonth)}</b>
            </div>
            <div>
              <small>All time</small>
              <b>{money(recurringAll)}</b>
            </div>
            <div>
              <small>Paying clients</small>
              <b>{new Set(recurringRows.map((x) => x.customer_id ?? x.customer_name)).size}</b>
            </div>
          </div>
          {activity.ruleOn && (
            <p className={`sp-recurring-note${activity.active ? "" : " warn"}`}>
              <Icon name={activity.active ? "checkCircle" : "warning"} size={13} />{" "}
              {activity.active
                ? `You're active: ${activity.summary}.`
                : `Recurring commission is paused: ${activity.summary}. Make a new direct sale to start earning it again.`}
            </p>
          )}
        </section>
      )}

      {ctx.franchise && (
        <section className="adm-panel fr-earn">
          <div className="fr-earn-head">
            <span className="fr-preview-ic">
              <Icon name={ctx.franchise.kind === "state" ? "flag" : "globe"} size={16} />
            </span>
            <div>
              <span className="fr-earn-eyebrow">Franchise earnings</span>
              <b>
                You&apos;re the {FRANCHISE_LABEL[ctx.franchise.kind]} for {franchiseArea}
              </b>
              <span>
                You earn {ctx.franchise.pct}% on every sale by the other sales members in {franchiseArea} — on top of your own commission.
              </span>
            </div>
            <Link href="/sales/commissions?kind=franchise" className="btn btn-secondary btn-sm">
              See all <Icon name="chevronRight" size={12} />
            </Link>
          </div>
          <div className="fr-earn-stats">
            <div>
              <span>Area sales · this month</span>
              <b>{money(franchiseMonthRows.reduce((a, b) => a + Number(b.sale_amount), 0))}</b>
            </div>
            <div>
              <span>Franchise earnings · this month</span>
              <b className="fr-gold">{money(s.franchiseMonth)}</b>
            </div>
            <div>
              <span>Franchise earnings · all time</span>
              <b>{money(s.franchiseEarned)}</b>
            </div>
            <div>
              <span>Sales counted · this month</span>
              <b>{franchiseMonthRows.length}</b>
            </div>
          </div>
        </section>
      )}

      <div className="adm-kpis">
        {kpis.map((k) => (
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

      <div className="adm-stat-strip">
        {stats.map((x) => (
          <div className="adm-stat" key={x.label}>
            <span className="adm-stat-icon">
              <Icon name={x.icon} size={14} />
            </span>
            <div>
              <span>{x.label}</span>
              <b>{x.value}</b>
            </div>
          </div>
        ))}
      </div>

      {location && (
        <div className="adm-panel">
          <div className="adm-panel-head">
            <div>
              <h3>Customers in {place}</h3>
              <p>Registered accounts in this {location.state ? "state, city by city" : "country, state by state"} · change or clear it from the top bar</p>
            </div>
          </div>
          {areas.length === 0 ? (
            <p className="text-sm text-muted">No customers registered here yet.</p>
          ) : (
            <div style={{ overflowX: "auto" }}>
              <table className="dtable">
                <thead>
                  <tr>
                    <th>{location.state ? "City" : "State"}</th>
                    <th>Customers</th>
                    <th>Bought a plan</th>
                    <th>Revenue</th>
                  </tr>
                </thead>
                <tbody>
                  {areas.map((a) => (
                    <tr key={a.name}>
                      <td>{a.name}</td>
                      <td>{a.customers}</td>
                      <td>{a.buyers}</td>
                      <td>{money(a.revenue)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      <div className="adm-grid adm-grid-2-1">
        <div className="adm-panel">
          <div className="adm-panel-head">
            <div>
              <h3>Sales revenue</h3>
              <p>Your confirmed sales · last 6 months</p>
            </div>
            <Link href="/sales/reports" className="adm-link">
              Reports <Icon name="chevronRight" size={12} />
            </Link>
          </div>
          <AreaChart data={series.map((m) => ({ label: m.label, count: Math.round(inrToLocal(m.revenue, cc)) }))} label="Monthly sales revenue" />
        </div>
        <div className="adm-panel">
          <div className="adm-panel-head">
            <div>
              <h3>What you sold</h3>
              <p>Confirmed sales by product</p>
            </div>
          </div>
          <Donut
            centerLabel="sales"
            segments={[
              { label: "Creator memberships", value: byType("creator_membership"), color: "var(--color-info)" },
              { label: "Brand memberships", value: byType("brand_membership"), color: "var(--color-gold)" },
              { label: "On-site services", value: byType("onsite_service"), color: "var(--adm-teal)" },
              { label: "Other", value: byType("other"), color: "var(--color-muted)" },
            ]}
          />
        </div>
      </div>

      <div className="adm-panel mb-16">
          <div className="adm-panel-head">
            <div>
              <h3>Your referral link</h3>
              <p>Every sign-up and purchase through it is credited to you</p>
            </div>
          </div>
          <ReferralLinkCard code={ctx.code} link={ctx.link} compact />
      </div>

      <div className="adm-panel mb-16">
        <div className="adm-panel-head">
          <div>
            <h3>Your clients</h3>
            <p>
              {ctx.customers.length
                ? `${ctx.customers.length} client${ctx.customers.length === 1 ? "" : "s"} joined with your code · ${s.referrals - s.leads} bought a plan`
                : "Creators, brands and agencies who sign up with your referral code show up here"}
            </p>
          </div>
          <Link href="/sales/customers" className="adm-link">
            All clients <Icon name="chevronRight" size={12} />
          </Link>
        </div>
        <DataTable
          rows={clients}
          emptyTitle="No clients yet"
          emptyDesc="Share your referral link or code — they enter it when they register and get the referral discount."
          columns={[
            {
              label: "Client",
              render: (c) => (
                <div className="admin-user-cell">
                  <span className="cell-primary">{c.name}</span>
                  <span className="text-xs text-muted">
                    {c.kind} · joined {fmtDate(c.joinedAt)}
                  </span>
                </div>
              ),
            },
            { label: "Stage", render: (c) => (c.purchases ? <StatusBadge tone="success">Customer</StatusBadge> : <StatusBadge tone="warning">Lead</StatusBadge>) },
            { label: "Membership", render: (c) => c.membershipPlan || "—" },
            { label: "Bought through you", render: (c) => (c.revenue ? money(c.revenue) : "—") },
            { label: "Account", render: (c) => <StatusBadge tone={c.status === "active" ? "success" : "neutral"}>{c.status.replace(/_/g, " ")}</StatusBadge> },
          ]}
          drawer={(c) => ({
            title: c.name,
            sub: (
              <>
                {c.purchases ? <StatusBadge tone="success">Customer</StatusBadge> : <StatusBadge tone="warning">Lead</StatusBadge>}
                <span>{c.kind}</span>
              </>
            ),
            body: (
              <DetailSection title="Client">
                <DetailList
                  items={[
                    { label: "Type", value: c.kind },
                    { label: "Signed up", value: fmtDate(c.joinedAt) },
                    { label: "Account status", value: c.status.replace(/_/g, " ") },
                    { label: "Current membership", value: c.membershipPlan || "None" },
                    { label: "Purchases through you", value: String(c.purchases) },
                    { label: "Revenue", value: c.revenue ? money(c.revenue) : "—" },
                  ]}
                />
              </DetailSection>
            ),
          })}
        />
      </div>

      <div className="adm-panel mb-16">
          <div className="adm-panel-head">
            <div>
              <h3>Your direct team</h3>
              <p>{ctx.team.length ? `${ctx.team.length} member${ctx.team.length === 1 ? "" : "s"} in your tree` : "Add your first agent from My Team"}</p>
            </div>
            <Link href="/sales/team" className="adm-link">
              Team <Icon name="chevronRight" size={12} />
            </Link>
          </div>
          <DataTable
            rows={teamTop}
            emptyTitle="No direct team members yet"
            emptyDesc="Add sales agents from My Team — they show up here with their sales."
            columns={[
              {
                label: "Member",
                render: (m) => (
                  <div className="sm-member">
                    <span className="sm-av"><Icon name="creators" size={18} /></span>
                    <b className="sm-name">{m.name}</b>
                  </div>
                ),
              },
              { label: "Status", render: (m) => <StatusBadge tone={m.status === "active" ? "success" : "neutral"}>{m.status === "active" ? "Active" : "Inactive"}</StatusBadge> },
              { label: "Sold (all time)", render: (m) => money(m.revenue) },
              { label: "Joined", render: (m) => fmtDate(m.joinedAt) },
            ]}
            drawer={(m) => ({
              title: m.name,
              sub: <span>Direct recruit · {m.referralCode ?? "no code"}</span>,
              body: (
                <DetailSection title="Member">
                  <DetailList
                    items={[
                      { label: "Status", value: m.status === "active" ? "Active" : "Inactive" },
                      { label: "Referral code", value: m.referralCode ?? "—" },
                      { label: "Sold (all time)", value: money(m.revenue) },
                      { label: "Joined", value: fmtDate(m.joinedAt) },
                    ]}
                  />
                </DetailSection>
              ),
            })}
          />
      </div>

      <div className="adm-panel">
        <div className="adm-panel-head">
          <div>
            <h3>Recent sales & commissions</h3>
            <p>Newest first — your own sales and your Team Sales</p>
          </div>
          <Link href="/sales/commissions" className="adm-link">
            All <Icon name="chevronRight" size={12} />
          </Link>
        </div>
        <DataTable
          rows={recent}
          emptyTitle="No sales yet"
          emptyDesc="Share your referral link — memberships bought through it are added automatically."
          columns={[
            { label: "Item", render: (r) => <b>{r.item_label}</b> },
            { label: "Type", render: (r) => (r.level > 0 ? <StatusBadge tone="gold">{saleKindLabel(r)}</StatusBadge> : <StatusBadge tone="info">Direct</StatusBadge>) },
            { label: "Sale", render: (r) => money(Number(r.sale_amount)) },
            { label: "Commission", render: (r) => money(Number(r.commission_amount)) },
            { label: "When", render: (r) => fmtRelativeTime(r.created_at) },
            { label: "Status", render: (r) => <StatusBadge tone={STATUS_TONE[r.status] ?? "neutral"}>{commissionStatusLabel(r.status)}</StatusBadge> },
          ]}
          drawer={(r) => ({
            title: r.item_label,
            sub: <StatusBadge tone={STATUS_TONE[r.status] ?? "neutral"}>{commissionStatusLabel(r.status)}</StatusBadge>,
            body: (
              <DetailSection title="Sale">
                <DetailList
                  items={[
                    { label: "Type", value: isFranchiseSale(r) ? `Franchise commission (${saleKindLabel(r)})` : r.level > 0 ? `Team Sales · level ${r.level}` : "Your own sale" },
                    { label: "Customer", value: r.customer_name || "—" },
                    { label: "Website", value: r.source === "onsite" ? "On-site Service Website" : "BrandGills AI Platform" },
                    { label: "Sale amount", value: money(Number(r.sale_amount)) },
                    { label: "Commission", value: `${money(Number(r.commission_amount))} (${r.commission_pct}%)` },
                    { label: "Recorded", value: fmtDate(r.created_at) },
                    { label: "Paid on", value: r.paid_at ? fmtDate(r.paid_at) : null },
                  ]}
                />
              </DetailSection>
            ),
          })}
        />
      </div>
    </div>
  );
}
