import { requireRole } from "@/lib/auth/require-role";
import { getSalesContext, scopeSalesContext } from "@/lib/sales-portal";
import { getSalesLocation } from "@/lib/admin/location";
import { REPEAT_SALE_MARKERS } from "@/lib/sales-activity";
import { PageHeader } from "@/components/ui/PageHeader";
import { DataTable } from "@/components/ui/DataTable";
import { MetricCard } from "@/components/dashboard/MetricCard";
import { FilterBar, StatusBadge } from "@/components/admin/AdminUi";
import { ExportCsvButton } from "@/components/ui/ExportCsvButton";
import { Icon, type IconName } from "@/components/icons/Icon";
import { dateRange } from "@/lib/admin/data";
import { fmtCurrencyLocalized } from "@/lib/currency";
import { fmtDate } from "@/lib/format";
import { isFranchiseSale, saleKindLabel, type ReferralSale } from "@brandgills/shared";
import "../../sales-earnings.css";

type Search = { source?: string; from?: string; to?: string; range?: string };
type Source = "direct" | "onsite" | "team" | "franchise";

const SOURCES: { key: Source; label: string; sub: string; icon: IconName }[] = [
  { key: "direct", label: "Direct sales", sub: "Memberships and credits bought on BrandGills by clients who joined with your code", icon: "qr" },
  { key: "onsite", label: "On-site sales", sub: "Services you sold and reported yourself", icon: "building" },
  { key: "team", label: "Team Sales", sub: "Your share of sales made by members in your team", icon: "users" },
  { key: "franchise", label: "Franchise", sub: "Your share of sales in your franchise area", icon: "globe" },
];

const sourceOf = (r: ReferralSale): Source => (r.level === 0 ? (r.source === "onsite" ? "onsite" : "direct") : isFranchiseSale(r) ? "franchise" : "team");
const isRepeat = (r: ReferralSale) => REPEAT_SALE_MARKERS.some((m) => (r.item_label ?? "").includes(m));
const EARNED = ["approved", "paid"];
const monthKey = (iso: string) => iso.slice(0, 7);
const monthLabel = (key: string) => new Date(`${key}-01T00:00:00`).toLocaleDateString("en-GB", { month: "short", year: "numeric" });

// Sales Team → My Earnings: what the member has earned, split by where it came
// from (direct sales on BrandGills, on-site sales they reported, team and
// franchise commission), month by month, with CSV / PDF export.
export default async function SalesEarningsPage({ searchParams }: { searchParams: Promise<Search> }) {
  const params = await searchParams;
  const me = await requireRole("sales");
  const full = await getSalesContext(me);
  const loc = await getSalesLocation();
  // The place picked at the top narrows platform sales to clients there; on-site sales are the member's own and stay.
  const scoped = scopeSalesContext(full, loc);
  const seen = new Set(scoped.sales.map((s) => s.id));
  const all = loc?.country ? [...scoped.sales, ...full.sales.filter((s) => s.source === "onsite" && s.level === 0 && !seen.has(s.id))] : full.sales;
  // Money in the currency of the country picked at the top (else the member's own).
  const money = (n: number) => fmtCurrencyLocalized(n, loc?.country || me.country);

  const { fromIso, toIso } = dateRange(params.from, params.to);
  const source = SOURCES.some((s) => s.key === params.source) ? (params.source as Source) : "";
  const rows = all
    .filter((r) => r.status !== "rejected" && r.status !== "cancelled")
    .filter((r) => (!fromIso || r.created_at >= fromIso) && (!toIso || r.created_at <= toIso))
    .filter((r) => !source || sourceOf(r) === source)
    .sort((a, b) => b.created_at.localeCompare(a.created_at));

  const sum = (list: ReferralSale[], k: "commission_amount" | "sale_amount" = "commission_amount") => list.reduce((n, r) => n + Number(r[k] || 0), 0);
  const earned = rows.filter((r) => EARNED.includes(r.status));
  const monthStart = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), 1)).toISOString();
  const showFranchise = !!full.franchise || full.sales.some(isFranchiseSale);
  const sources = SOURCES.filter((s) => s.key !== "franchise" || showFranchise);

  const bySource = sources.map((s) => {
    const list = rows.filter((r) => sourceOf(r) === s.key);
    const got = list.filter((r) => EARNED.includes(r.status));
    return {
      ...s,
      earned: sum(got),
      pending: sum(list.filter((r) => r.status === "pending")),
      count: list.length,
      salesValue: sum(list, "sale_amount"),
      recurring: sum(got.filter(isRepeat)),
    };
  });
  const totalEarned = sum(earned);

  // Month by month: earned (approved + paid) per source.
  const months = Array.from(new Set(rows.map((r) => monthKey(r.created_at)))).sort().reverse();
  const monthRows = months.map((m) => {
    const inMonth = earned.filter((r) => monthKey(r.created_at) === m);
    const per = Object.fromEntries(sources.map((s) => [s.key, sum(inMonth.filter((r) => sourceOf(r) === s.key))])) as Record<Source, number>;
    return { id: m, month: m, per, total: sum(inMonth), pending: sum(rows.filter((r) => monthKey(r.created_at) === m && r.status === "pending")) };
  });

  const STATUS: Record<string, { tone: string; label: string }> = {
    pending: { tone: "warning", label: "Waiting for approval" },
    approved: { tone: "info", label: "Approved" },
    paid: { tone: "success", label: "Paid" },
  };

  return (
    <div>
      <PageHeader title="My Earnings" sub="What you have earned and where it came from: direct sales on BrandGills, on-site sales you reported, and your share of team sales." />

      <div className="grid grid-4 mb-16">
        <MetricCard label="Total earned" value={money(totalEarned)} icon="wallet" note="Approved and paid" />
        <MetricCard label="Paid to you" value={money(sum(rows.filter((r) => r.status === "paid")))} icon="checkCircle" />
        <MetricCard label="Waiting for approval" value={money(sum(rows.filter((r) => r.status === "pending")))} icon="clock" />
        <MetricCard label="Earned this month" value={money(sum(earned.filter((r) => r.created_at >= monthStart)))} icon="trendUp" />
      </div>

      <section className="se-split mb-16" aria-label="Where your earnings come from">
        {bySource.map((s) => {
          const share = totalEarned > 0 ? Math.round((s.earned / totalEarned) * 100) : 0;
          return (
            <div className={`se-src${source === s.key ? " on" : ""}`} key={s.key}>
              <div className="se-src-h">
                <span className="se-src-ic">
                  <Icon name={s.icon} size={15} />
                </span>
                <div>
                  <b>{s.label}</b>
                  <small>{s.sub}</small>
                </div>
              </div>
              <div className="se-src-amt">{money(s.earned)}</div>
              <div className="se-bar" aria-hidden>
                <i style={{ width: `${share}%` }} />
              </div>
              <dl>
                <dt>Share of earnings</dt>
                <dd>{share}%</dd>
                <dt>{s.key === "team" || s.key === "franchise" ? "Commissions" : "Sales"}</dt>
                <dd>{s.count}</dd>
                <dt>Sales value</dt>
                <dd>{money(s.salesValue)}</dd>
                {s.key === "direct" && (
                  <>
                    <dt>From renewals</dt>
                    <dd>{money(s.recurring)}</dd>
                  </>
                )}
                <dt>Waiting for approval</dt>
                <dd>{money(s.pending)}</dd>
              </dl>
            </div>
          );
        })}
      </section>

      <div className="table-wrap mb-16">
        <FilterBar
          basePath="/sales/earnings"
          values={params}
          dates
          selects={[{ name: "source", label: "From", options: sources.map((s) => ({ value: s.key, label: s.label })) }]}
          right={
            <ExportCsvButton
              filename="my-earnings-by-month.csv"
              title="My Earnings by month"
              headers={["Month", ...sources.map((s) => s.label), "Total earned", "Waiting for approval"]}
              rows={monthRows.map((m) => [monthLabel(m.month), ...sources.map((s) => money(m.per[s.key])), money(m.total), money(m.pending)])}
            />
          }
        />
        <DataTable
          rows={monthRows}
          emptyTitle="No earnings yet"
          emptyDesc={all.length ? "Nothing in these dates. Try clearing the filters." : "Share your referral link or report an on-site sale to start earning."}
          columns={[
            { label: "Month", render: (m) => <b>{monthLabel(m.month)}</b>, nowrap: true },
            ...sources.map((s) => ({ label: s.label, render: (m: (typeof monthRows)[number]) => (m.per[s.key] ? money(m.per[s.key]) : "—"), align: "right" as const, nowrap: true })),
            { label: "Total earned", render: (m) => <b>{money(m.total)}</b>, align: "right" as const, nowrap: true },
            { label: "Waiting", render: (m) => (m.pending ? money(m.pending) : "—"), align: "right" as const, nowrap: true },
          ]}
        />
      </div>

      <div className="table-wrap">
        <div className="se-table-h">
          <h3>Every commission</h3>
          <ExportCsvButton
            filename="my-earnings.csv"
            title="My Earnings"
            headers={["Date", "From", "Type", "Item", "Client", "Sale amount", "Commission %", "Commission", "Status"]}
            rows={rows.map((r) => [
              fmtDate(r.created_at),
              SOURCES.find((s) => s.key === sourceOf(r))?.label ?? "",
              saleKindLabel(r),
              r.item_label,
              r.customer_name ?? "",
              money(Number(r.sale_amount)),
              `${Number(r.commission_pct)}%`,
              money(Number(r.commission_amount)),
              STATUS[r.status]?.label ?? r.status,
            ])}
          />
        </div>
        <DataTable
          rows={rows.slice(0, 200)}
          emptyTitle="No commissions yet"
          emptyDesc="They show here as soon as a sale is credited to you."
          columns={[
            { label: "Date", render: (r) => fmtDate(r.created_at), nowrap: true },
            {
              label: "From",
              render: (r) => (
                <div className="admin-user-cell">
                  <span className="cell-primary">{SOURCES.find((s) => s.key === sourceOf(r))?.label}</span>
                  <span className="se-sub">{r.item_label}{isRepeat(r) ? " · renewal" : ""}</span>
                </div>
              ),
            },
            { label: "Client", render: (r) => r.customer_name || "—" },
            { label: "Sale", render: (r) => money(Number(r.sale_amount)), align: "right" as const, nowrap: true },
            { label: "Commission", render: (r) => <b>{money(Number(r.commission_amount))}</b>, align: "right" as const, nowrap: true },
            { label: "Status", render: (r) => <StatusBadge tone={STATUS[r.status]?.tone ?? "neutral"}>{STATUS[r.status]?.label ?? r.status}</StatusBadge> },
          ]}
        />
        {rows.length > 200 && <p className="se-more">Showing the latest 200. Download the CSV or PDF for all {rows.length}.</p>}
      </div>
    </div>
  );
}
