import { requireRole } from "@/lib/auth/require-role";
import { getSalesContext, isLive, salesSummary } from "@/lib/sales-portal";
import { PageHeader } from "@/components/ui/PageHeader";
import { MetricCard } from "@/components/dashboard/MetricCard";
import { SectionCard, StatusBadge } from "@/components/admin/AdminUi";
import { fmtCurrencyLocalized } from "@/lib/currency";

// §4.22 "Set individual or team-based sales targets and monitor achievements".
export default async function SalesTargetsPage() {
  const me = await requireRole("sales");
  const ctx = await getSalesContext(me);
  const s = salesSummary(ctx);
  const money = (n: number) => fmtCurrencyLocalized(n, me.country);

  // Achievement per month = own confirmed direct sales in that month.
  const achieved = (period: string) =>
    ctx.sales.filter((x) => x.level === 0 && isLive(x) && x.created_at.slice(0, 7) === period.slice(0, 7)).reduce((a, b) => a + Number(b.sale_amount), 0);
  const rows = ctx.targets.map((t) => ({ ...t, achieved: achieved(t.period) }));
  const hit = rows.filter((r) => r.amount > 0 && r.achieved >= r.amount).length;
  const now = new Date();
  const daysLeft = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate() - now.getDate();
  const perDay = s.target && s.target > s.monthRevenue ? (s.target - s.monthRevenue) / Math.max(1, daysLeft) : 0;

  return (
    <div>
      <PageHeader title="Targets" sub="Monthly sales targets set by the admin, and how you're tracking against them." />
      <div className="grid grid-4 mb-16">
        <MetricCard label="This month's target" value={s.target ? money(s.target) : "Not set"} icon="target" />
        <MetricCard label="Achieved so far" value={money(s.monthRevenue)} icon="trendUp" note={s.targetPct != null ? `${s.targetPct}% of target` : undefined} />
        <MetricCard label="Needed per day" value={s.target ? (perDay > 0 ? money(perDay) : "Target reached") : "—"} icon="clock" note={`${daysLeft} day${daysLeft === 1 ? "" : "s"} left this month`} />
        <MetricCard label="Targets hit" value={`${hit} / ${rows.length}`} icon="checkCircle" />
      </div>

      {s.target ? (
        <div className="adm-panel mb-16">
          <div className="adm-panel-head">
            <div>
              <h3>This month</h3>
              <p>
                {money(s.monthRevenue)} of {money(s.target)}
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
        <table className="dtable">
          <thead>
            <tr>
              <th>Month</th>
              <th>Target</th>
              <th>Achieved</th>
              <th>Progress</th>
              <th>Result</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={5} className="text-sm text-muted">
                  No targets set yet — the admin sets them from the Sales Team page.
                </td>
              </tr>
            ) : (
              rows.map((r) => {
                const pct = r.amount ? Math.round((r.achieved / r.amount) * 100) : 0;
                const current = r.period.slice(0, 7) === new Date().toISOString().slice(0, 7);
                return (
                  <tr key={r.period}>
                    <td>{new Date(r.period).toLocaleDateString("en-GB", { month: "long", year: "numeric" })}</td>
                    <td>{money(r.amount)}</td>
                    <td>{money(r.achieved)}</td>
                    <td>
                      <div className="sp-mini-target">
                        <span>
                          <i style={{ width: `${Math.min(100, pct)}%` }} />
                        </span>
                        {pct}%
                      </div>
                    </td>
                    <td>
                      {pct >= 100 ? <StatusBadge tone="success">Achieved</StatusBadge> : current ? <StatusBadge tone="info">In progress</StatusBadge> : <StatusBadge tone="neutral">Missed</StatusBadge>}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </SectionCard>
    </div>
  );
}
