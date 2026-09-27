import { requireRole } from "@/lib/auth/require-role";
import { getSalesContext, salesSummary } from "@/lib/sales-portal";
import { PageHeader } from "@/components/ui/PageHeader";
import { DataTable } from "@/components/ui/DataTable";
import { MetricCard } from "@/components/dashboard/MetricCard";
import { FilterBar, Pagination, StatusBadge } from "@/components/admin/AdminUi";
import { ExportCsvButton } from "@/components/ui/ExportCsvButton";
import { PAGE_SIZE, humanize, pageFrom } from "@/lib/admin/data";
import { fmtCurrencyLocalized } from "@/lib/currency";
import { fmtDate } from "@/lib/format";
import { REFERRAL_STATUSES, type ReferralSale } from "@brandgills/shared";

type Search = { status?: string; kind?: string; source?: string; page?: string };
const TONE: Record<string, string> = { pending: "warning", approved: "info", paid: "success", rejected: "danger", cancelled: "neutral" };

// Sales, referral, transaction and commission history (§4.22).
export default async function SalesCommissionsPage({ searchParams }: { searchParams: Promise<Search> }) {
  const params = await searchParams;
  const me = await requireRole("sales");
  const ctx = await getSalesContext(me);
  const s = salesSummary(ctx);
  const page = pageFrom(params.page);
  const money = (n: number) => fmtCurrencyLocalized(n, me.country);

  let list = ctx.sales;
  if (params.status && (REFERRAL_STATUSES as readonly string[]).includes(params.status)) list = list.filter((r) => r.status === params.status);
  if (params.kind === "direct") list = list.filter((r) => r.level === 0);
  if (params.kind === "team") list = list.filter((r) => r.level > 0);
  if (params.source === "platform" || params.source === "onsite") list = list.filter((r) => r.source === params.source);
  const rows = list.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  return (
    <div>
      <PageHeader title="Sales & Commissions" sub="Every sale credited to you and every team override, with where its commission is in the approve → pay flow." />
      <div className="grid grid-4 mb-16">
        <MetricCard label="Pending approval" value={money(s.pending)} icon="clock" />
        <MetricCard label="Approved (to be paid)" value={money(s.approved)} icon="checkCircle" />
        <MetricCard label="Paid to you" value={money(s.paid)} icon="wallet" />
        <MetricCard label="Rejected" value={money(s.rejected)} icon="close" />
      </div>
      <div className="table-wrap">
        <FilterBar
          basePath="/sales/commissions"
          values={params}
          selects={[
            { name: "status", label: "Status", options: REFERRAL_STATUSES.map((x) => ({ value: x, label: humanize(x) })) },
            {
              name: "kind",
              label: "Type",
              options: [
                { value: "direct", label: "My own sales" },
                { value: "team", label: "Team overrides" },
              ],
            },
            {
              name: "source",
              label: "Website",
              options: [
                { value: "platform", label: "AI Platform" },
                { value: "onsite", label: "On-site services" },
              ],
            },
          ]}
          right={
            <ExportCsvButton
              filename="my-commissions.csv"
              headers={["Date", "Item", "Type", "Website", "Customer", "Sale", "Commission %", "Commission", "Status", "Paid on"]}
              rows={list.map((r) => [
                fmtDate(r.created_at),
                r.item_label,
                r.level ? `Team L${r.level}` : "Direct",
                r.source === "onsite" ? "On-site" : "AI Platform",
                r.customer_name ?? "",
                money(Number(r.sale_amount)),
                Number(r.commission_pct),
                money(Number(r.commission_amount)),
                r.status,
                r.paid_at ? fmtDate(r.paid_at) : "",
              ])}
            />
          }
        />
        <DataTable<ReferralSale>
          rows={rows}
          emptyTitle="No sales yet"
          emptyDesc="Memberships bought through your link are added automatically; report on-site service sales from the sidebar."
          columns={[
            {
              label: "Sale",
              render: (r) => (
                <div className="admin-user-cell">
                  <span className="cell-primary">{r.item_label}</span>
                  <span className="text-xs text-muted">
                    {fmtDate(r.created_at)} · {r.source === "onsite" ? "On-site service website" : "AI Platform"}
                    {r.customer_name ? ` · ${r.customer_name}` : ""}
                  </span>
                </div>
              ),
            },
            { label: "Type", render: (r) => (r.level ? <StatusBadge tone="gold">Team L{r.level}</StatusBadge> : <StatusBadge tone="info">Direct</StatusBadge>) },
            { label: "Sale", render: (r) => money(Number(r.sale_amount)) },
            { label: "Commission", render: (r) => `${money(Number(r.commission_amount))} (${r.commission_pct}%)` },
            {
              label: "Status",
              render: (r) => (
                <div className="admin-user-cell">
                  <StatusBadge tone={TONE[r.status] ?? "neutral"}>{humanize(r.status)}</StatusBadge>
                  {r.paid_at && <span className="text-xs text-muted">Paid {fmtDate(r.paid_at)}</span>}
                  {r.status === "paid" && r.note && <span className="text-xs text-muted">Ref: {r.note}</span>}
                </div>
              ),
            },
          ]}
        />
        <Pagination basePath="/sales/commissions" values={params} page={page} pageSize={PAGE_SIZE} total={list.length} />
      </div>
    </div>
  );
}
