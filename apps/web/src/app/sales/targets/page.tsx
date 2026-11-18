import { requireRole } from "@/lib/auth/require-role";
import { countsForTarget, getSalesContext, isLive, salesSummary, scopeSalesContext } from "@/lib/sales-portal";
import { getSalesLocation } from "@/lib/admin/location";
import { FilterBar } from "@/components/admin/AdminUi";
import { dateRange } from "@/lib/admin/data";
import { PageHeader } from "@/components/ui/PageHeader";
import { MetricCard } from "@/components/dashboard/MetricCard";
import { SectionCard, StatusBadge } from "@/components/admin/AdminUi";
import { fmtCurrencyLocalized } from "@/lib/currency";
import { fmtDate } from "@/lib/format";
import { DataTable } from "@/components/ui/DataTable";
import { DetailList, DetailSection } from "@/components/ui/DrawerRow";

// §4.22 "Set individual or team-based sales targets and monitor achievements".
export default async function SalesTargetsPage({ searchParams }: { searchParams: Promise<{ from?: string; to?: string; range?: string }> }) {
  const me = await requireRole("sales");
  const params = await searchParams;
  const { fromIso, toIso } = dateRange(params.from, params.to);
  const loc = await getSalesLocation();
  const ctx = scopeSalesContext(await getSalesContext(me), loc);
  const s = salesSummary(ctx);
  // Money in the currency of the country picked at the top (else the member's own).
  const money = (n: number) => fmtCurrencyLocalized(n, loc?.country || me.country);

  // Achievement per month = own confirmed direct sales in that month (plus, for a Franchise Partner, the other sales in their area).
  const achieved = (period: string) =>
    ctx.sales.filter((x) => countsForTarget(x) && isLive(x) && x.created_at.slice(0, 7) === period.slice(0, 7)).reduce((a, b) => a + Number(b.sale_amount), 0);
  // The custom date filter keeps the months that fall between the two days.
  const rows = ctx.targets
    .filter((t) => (!fromIso || t.period >= fromIso.slice(0, 7)) && (!toIso || t.period.slice(0, 7) <= toIso.slice(0, 7)))
    .map((t) => ({ ...t, achieved: achieved(t.period) }));
  const pctOf = (r: { amount: number; achieved: number }) => (r.amount ? Math.round((r.achieved / r.amount) * 100) : 0);
  const isCurrent = (period: string) => period.slice(0, 7) === new Date().toISOString().slice(0, 7);
  const monthLabel = (period: string) => new Date(period).toLocaleDateString("en-GB", { month: "long", year: "numeric" });
  const hit = rows.filter((r) => r.amount > 0 && r.achieved >= r.amount).length;
  const now = new Date();
  const daysLeft = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate() - now.getDate();
  const perDay = s.target && s.target > s.targetAchieved ? (s.target - s.targetAchieved) / Math.max(1, daysLeft) : 0;

  return (
    <div>
      <PageHeader
        title="Targets"
        sub={ctx.franchise ? "Monthly targets set by BrandGills. As a Franchise Partner, every sale in your area counts toward yours." : "Monthly sales targets set by BrandGills, and how you're tracking against them."}
      />
      <div className="grid grid-4 mb-16">
        <MetricCard label="This month's target" value={s.target ? money(s.target) : "Not set"} icon="target" />
        <MetricCard label="Achieved so far" value={money(s.targetAchieved)} icon="trendUp" note={s.targetPct != null ? `${s.targetPct}% of target` : undefined} />
        <MetricCard label="Needed per day" value={s.target ? (perDay > 0 ? money(perDay) : "Target reached") : "—"} icon="clock" note={`${daysLeft} day${daysLeft === 1 ? "" : "s"} left this month`} />
        <MetricCard label="Targets hit" value={`${hit} / ${rows.length}`} icon="checkCircle" />
      </div>

      {(() => {
        const current = ctx.targets.find((t) => isCurrent(t.period));
        if (!current || (!current.note && !current.banner)) return null;
        return (
          <div className="adm-panel mb-16 st-offer">
            {current.banner && (
              // eslint-disable-next-line @next/next/no-img-element
              <img className="st-offer-banner" src={current.banner} alt="Reward for reaching this month's target" />
            )}
            {current.note && (
              <div className="st-offer-note">
                <b>From the BrandGills team</b>
                <p>{current.note}</p>
              </div>
            )}
          </div>
        );
      })()}

      {s.target ? (
        <div className="adm-panel mb-16">
          <div className="adm-panel-head">
            <div>
              <h3>This month</h3>
              <p>
                {money(s.targetAchieved)} of {money(s.target)}
              </p>
            </div>
            <b className="sp-big-pct">{s.targetPct}%</b>
          </div>
          <div className="sp-target-bar lg">
            <span style={{ width: `${Math.min(100, s.targetPct ?? 0)}%` }} />
          </div>
        </div>
      ) : null}

      <SectionCard title="Target history" flush>
        <DataTable
          rows={rows}
          emptyTitle="No targets set yet"
          emptyDesc="BrandGills sets your monthly targets. They show here once set."
          columns={[
            { label: "Month", render: (r) => monthLabel(r.period) },
            { label: "Target", render: (r) => money(r.amount) },
            { label: "Achieved", render: (r) => money(r.achieved) },
            {
              label: "Progress",
              render: (r) => (
                <div className="sp-mini-target">
                  <span>
                    <i style={{ width: `${Math.min(100, pctOf(r))}%` }} />
                  </span>
                  {pctOf(r)}%
                </div>
              ),
            },
            { label: "Result", render: (r) => <ResultBadge pct={pctOf(r)} current={isCurrent(r.period)} /> },
          ]}
          drawer={(r) => {
            const monthSales = ctx.sales.filter((x) => countsForTarget(x) && isLive(x) && x.created_at.slice(0, 7) === r.period.slice(0, 7));
            return {
              title: monthLabel(r.period),
              sub: <ResultBadge pct={pctOf(r)} current={isCurrent(r.period)} />,
              body: (
                <>
                  <DetailSection title="Target">
                    <DetailList
                      items={[
                        { label: "Target", value: money(r.amount) },
                        { label: "Achieved", value: money(r.achieved) },
                        { label: "Progress", value: `${pctOf(r)}%` },
                        { label: r.achieved >= r.amount ? "Over target by" : "Short by", value: money(Math.abs(r.amount - r.achieved)) },
                        { label: "Sales that month", value: String(monthSales.length) },
                      ]}
                    />
                  </DetailSection>
                  <DetailSection title="Sales that counted">
                    {monthSales.length === 0 ? (
                      <p className="text-sm text-muted">No confirmed sales that month.</p>
                    ) : (
                      <table className="dtable">
                        <thead>
                          <tr>
                            <th>Item</th>
                            <th>Date</th>
                            <th>Amount</th>
                          </tr>
                        </thead>
                        <tbody>
                          {monthSales.map((x) => (
                            <tr key={x.id}>
                              <td>{x.item_label}</td>
                              <td>{fmtDate(x.created_at)}</td>
                              <td>{money(Number(x.sale_amount))}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}
                  </DetailSection>
                </>
              ),
            };
          }}
        />
      </SectionCard>
    </div>
  );
}

function ResultBadge({ pct, current }: { pct: number; current: boolean }) {
  if (pct >= 100) return <StatusBadge tone="success">Achieved</StatusBadge>;
  return current ? <StatusBadge tone="info">In progress</StatusBadge> : <StatusBadge tone="neutral">Missed</StatusBadge>;
}
