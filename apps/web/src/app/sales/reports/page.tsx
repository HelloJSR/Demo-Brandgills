import { requireRole } from "@/lib/auth/require-role";
import { getSalesContext, isLive, monthlySeries, scopeSalesContext } from "@/lib/sales-portal";
import { getSalesLocation } from "@/lib/admin/location";
import { PageHeader } from "@/components/ui/PageHeader";
import { FilterBar, SectionCard } from "@/components/admin/AdminUi";
import { dateRange } from "@/lib/admin/data";
import { ExportCsvButton } from "@/components/ui/ExportCsvButton";
import { fmtCurrencyLocalized } from "@/lib/currency";
import type { ReferralSale } from "@brandgills/shared";

const ITEM_LABEL: Record<string, string> = { creator_membership: "Creator memberships", brand_membership: "Brand memberships", onsite_service: "On-site services", other: "Other" };

// §4.22 "website-wise, membership-wise, service-wise and sales-person-wise reports" — for this member and their team.
type Search = { from?: string; to?: string; range?: string };

export default async function SalesReportsPage({ searchParams }: { searchParams: Promise<Search> }) {
  const params = await searchParams;
  const me = await requireRole("sales");
  const full = await getSalesContext(me);
  const loc = await getSalesLocation();
  const scoped = scopeSalesContext(full, loc);
  // The place picked at the top narrows platform sales to clients there; on-site sales are the member's own and stay.
  const seen = new Set(scoped.sales.map((s) => s.id));
  const withOnsite = loc?.country ? [...scoped.sales, ...full.sales.filter((s) => s.source === "onsite" && s.level === 0 && !seen.has(s.id))] : scoped.sales;
  // The dates picked in the filter.
  const { fromIso, toIso } = dateRange(params.from, params.to);
  const inDates = (s: { created_at: string }) => (!fromIso || s.created_at >= fromIso) && (!toIso || s.created_at <= toIso);
  const ctx = { ...scoped, sales: withOnsite.filter(inDates), teamSales: scoped.teamSales.filter(inDates) };
  // Money in the currency of the country picked at the top (else the member's own).
  const money = (n: number) => fmtCurrencyLocalized(n, loc?.country || me.country);
  const own = ctx.sales.filter((s) => s.level === 0 && isLive(s));

  const group = <K extends string>(list: ReferralSale[], key: (s: ReferralSale) => K) => {
    const m = new Map<K, { count: number; revenue: number; commission: number }>();
    for (const s of list) {
      const k = key(s);
      const g = m.get(k) ?? { count: 0, revenue: 0, commission: 0 };
      g.count += 1;
      g.revenue += Number(s.sale_amount);
      g.commission += Number(s.commission_amount);
      m.set(k, g);
    }
    return [...m.entries()].sort((a, b) => b[1].revenue - a[1].revenue);
  };
  const byWebsite = group(own, (s) => (s.source === "onsite" ? "On-site Service Website" : "BrandGills AI Platform"));
  const byItem = group(own, (s) => ITEM_LABEL[s.item_type] ?? s.item_type);
  const byService = group(
    own.filter((s) => s.item_type === "onsite_service" || s.item_type === "other"),
    (s) => s.item_label,
  );
  const series = monthlySeries(ctx, 12);
  const people = [
    { name: `${me.full_name || "You"} (you)`, sales: own.length, revenue: own.reduce((a, b) => a + Number(b.sale_amount), 0) },
    ...ctx.team.map((m) => {
      const mine = ctx.teamSales.filter((x) => x.sales_id === m.id && isLive(x));
      return { name: `${m.name} (L${m.depth})`, sales: mine.length, revenue: mine.reduce((a, b) => a + Number(b.sale_amount), 0) };
    }),
  ].sort((a, b) => b.revenue - a.revenue);

  return (
    <div>
      <PageHeader title="Reports" sub="Your confirmed sales broken down by website, product, service and team member." />
      <div className="table-wrap mb-16">
        <FilterBar
          basePath="/sales/reports"
          values={params}
          dates
          right={
            <ExportCsvButton
              filename="sales-report.csv"
              title="Sales report"
              headers={["Group", "Name", "Sales", "Revenue", "Commission"]}
              rows={[
                ...byWebsite.map(([k, g]) => ["Website", k, g.count, money(g.revenue), money(g.commission)]),
                ...byItem.map(([k, g]) => ["Product", k, g.count, money(g.revenue), money(g.commission)]),
                ...byService.map(([k, g]) => ["Service", k, g.count, money(g.revenue), money(g.commission)]),
                ...people.map((p) => ["Member", p.name, p.sales, money(p.revenue), ""]),
                ...series.map((m) => ["Month", m.label, "", money(m.revenue), money(m.commission)]),
              ]}
            />
          }
        />
      </div>
      <div className="adm-grid adm-grid-2-1 mb-16">
        <SectionCard title="Website-wise" flush>
          <Table rows={byWebsite} first="Website" money={money} />
        </SectionCard>
        <SectionCard title="Membership / product-wise" flush>
          <Table rows={byItem} first="Product" money={money} />
        </SectionCard>
      </div>
      <div className="adm-grid adm-grid-2-1 mb-16">
        <SectionCard title="Service-wise (on-site)" flush>
          <Table rows={byService} first="Service" money={money} />
        </SectionCard>
        <SectionCard title="Sales-person-wise (you + team)" flush>
          <table className="dtable">
            <thead>
              <tr>
                <th>Member</th>
                <th>Sales</th>
                <th>Revenue</th>
              </tr>
            </thead>
            <tbody>
              {people.map((p) => (
                <tr key={p.name}>
                  <td>{p.name}</td>
                  <td>{p.sales}</td>
                  <td>{money(p.revenue)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </SectionCard>
      </div>
      <SectionCard title="Month by month (last 12)" flush>
        <table className="dtable">
          <thead>
            <tr>
              <th>Month</th>
              <th>Revenue</th>
              <th>Commission earned</th>
            </tr>
          </thead>
          <tbody>
            {series
              .slice()
              .reverse()
              .map((m, i) => (
                <tr key={`${m.label}-${i}`}>
                  <td>{m.label}</td>
                  <td>{money(m.revenue)}</td>
                  <td>{money(m.commission)}</td>
                </tr>
              ))}
          </tbody>
        </table>
      </SectionCard>
    </div>
  );
}

function Table({ rows, first, money }: { rows: [string, { count: number; revenue: number; commission: number }][]; first: string; money: (n: number) => string }) {
  return (
    <table className="dtable">
      <thead>
        <tr>
          <th>{first}</th>
          <th>Sales</th>
          <th>Revenue</th>
          <th>Your commission</th>
        </tr>
      </thead>
      <tbody>
        {rows.length === 0 ? (
          <tr>
            <td colSpan={4} className="text-sm text-muted">
              No confirmed sales yet.
            </td>
          </tr>
        ) : (
          rows.map(([k, g]) => (
            <tr key={k}>
              <td>{k}</td>
              <td>{g.count}</td>
              <td>{money(g.revenue)}</td>
              <td>{money(g.commission)}</td>
            </tr>
          ))
        )}
      </tbody>
    </table>
  );

}
