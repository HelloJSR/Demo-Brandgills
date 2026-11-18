import { requireRole } from "@/lib/auth/require-role";
import { commissionStatusLabel, getSalesContext, salesSummary, scopeSalesContext } from "@/lib/sales-portal";
import { getSalesLocation } from "@/lib/admin/location";
import { PageHeader } from "@/components/ui/PageHeader";
import { DataTable } from "@/components/ui/DataTable";
import { DetailList, DetailSection } from "@/components/ui/DrawerRow";
import { MetricCard } from "@/components/dashboard/MetricCard";
import { FilterBar, Pagination, StatusBadge } from "@/components/admin/AdminUi";
import { ExportCsvButton } from "@/components/ui/ExportCsvButton";
import { PAGE_SIZE, humanize, pageFrom, dateRange } from "@/lib/admin/data";
import { fmtCurrencyLocalized } from "@/lib/currency";
import { fmtDate } from "@/lib/format";
import { REFERRAL_STATUSES, isFranchiseSale, isTeamSale, saleKindLabel, type ReferralSale } from "@brandgills/shared";
import { getSalesPayoutOverview } from "@/lib/sales-payouts";
import { SalesPayoutRequestCard } from "@/components/sales/SalesPayoutRequestCard";

type Search = { status?: string; kind?: string; source?: string; from?: string; to?: string; range?: string; page?: string };
const TONE: Record<string, string> = { pending: "warning", approved: "info", paid: "success", rejected: "danger", cancelled: "neutral" };

/** Direct / Team L1 / State franchise. */
function kindBadge(r: ReferralSale, direct = "Direct") {
  if (r.level === 0) return <StatusBadge tone="info">{direct}</StatusBadge>;
  return <StatusBadge tone="gold">{saleKindLabel(r)}</StatusBadge>;
}

// Sales, referral, transaction and commission history (§4.22).
export default async function SalesCommissionsPage({ searchParams }: { searchParams: Promise<Search> }) {
  const params = await searchParams;
  const me = await requireRole("sales");
  const loc = await getSalesLocation();
  const ctx = scopeSalesContext(await getSalesContext(me), loc);
  const s = salesSummary(ctx);
  const page = pageFrom(params.page);
  // Money in the currency of the country picked at the top (else the member's own).
  const money = (n: number) => fmtCurrencyLocalized(n, loc?.country || me.country);
  const payout = await getSalesPayoutOverview(me.id);
  const hasPending = payout.requests.some((r) => r.status === "pending");
  const underMinimum = payout.minimum > 0 && payout.available < payout.minimum;
  const canRequest = payout.ready && !!me.payout_method && !hasPending && payout.available > 0 && !underMinimum && payout.net > 0;

  let list = ctx.sales;
  if (params.status && (REFERRAL_STATUSES as readonly string[]).includes(params.status)) list = list.filter((r) => r.status === params.status);
  const { fromIso, toIso } = dateRange(params.from, params.to);
  if (fromIso) list = list.filter((r) => r.created_at >= fromIso);
  if (toIso) list = list.filter((r) => r.created_at <= toIso);
  if (params.kind === "direct") list = list.filter((r) => r.level === 0);
  if (params.kind === "team") list = list.filter(isTeamSale);
  if (params.kind === "franchise") list = list.filter(isFranchiseSale);
  if (params.source === "platform" || params.source === "onsite") list = list.filter((r) => r.source === params.source);
  const rows = list.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  return (
    <div>
      <PageHeader title="Sales & Commissions" sub={`Every sale credited to you and every Team Sales${ctx.franchise ? " and franchise" : ""} commission, with where its commission is in the approve → pay flow.`} />
      <SalesPayoutRequestCard
        availableLabel={money(payout.available)}
        feeLabel={payout.fee > 0 ? money(payout.fee) : null}
        netLabel={money(payout.net)}
        minimumLabel={payout.minimum > 0 ? money(payout.minimum) : null}
        hasMethod={!!me.payout_method}
        hasPending={hasPending}
        canRequest={canRequest}
        note={!payout.ready ? "Payout requests aren't switched on yet." : payout.available <= 0 ? "Nothing approved yet — commissions show here once BrandGills approves them." : underMinimum ? `Reach the minimum of ${money(payout.minimum)} to request a payout.` : undefined}
      />

      {payout.requests.length > 0 && (
        <div className="table-wrap mb-16">
          <DataTable
            rows={payout.requests}
            columns={[
              { label: "Requested", render: (r) => fmtDate(r.requested_at), nowrap: true },
              { label: "Amount", render: (r) => money(Number(r.amount)), align: "right" as const, nowrap: true },
              { label: "Fee", render: (r) => (Number(r.platform_fee) > 0 ? money(Number(r.platform_fee)) : "—"), align: "right" as const, nowrap: true },
              { label: "You receive", render: (r) => <b>{money(Number(r.net_amount))}</b>, align: "right" as const, nowrap: true },
              { label: "Status", render: (r) => <StatusBadge tone={r.status === "paid" ? "success" : r.status === "rejected" ? "danger" : "warning"}>{r.status === "pending" ? "Waiting for BrandGills" : r.status === "paid" ? "Paid" : "Declined"}</StatusBadge> },
              { label: "Note", render: (r) => r.admin_note || (r.processed_at ? fmtDate(r.processed_at) : "—") },
            ]}
          />
        </div>
      )}

      <div className="grid grid-4 mb-16">
        <MetricCard label="Pending approval" value={money(s.pending)} icon="clock" />
        <MetricCard label="Completed (to be paid)" value={money(s.approved)} icon="checkCircle" />
        <MetricCard label="Paid to you" value={money(s.paid)} icon="wallet" />
        <MetricCard label="Rejected" value={money(s.rejected)} icon="close" />
      </div>
      <div className="table-wrap">
        <FilterBar
          basePath="/sales/commissions"
          values={params}
          dates
          selects={[
            { name: "status", label: "Status", options: REFERRAL_STATUSES.filter((x) => x !== "rejected").map((x) => ({ value: x, label: commissionStatusLabel(x) })) },
            {
              name: "kind",
              label: "Type",
              options: [
                { value: "direct", label: "My own sales" },
                { value: "team", label: "Team Sales" },
                ...(ctx.franchise || ctx.sales.some(isFranchiseSale) ? [{ value: "franchise", label: "Franchise commission" }] : []),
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
                saleKindLabel(r),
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
            { label: "Type", render: (r) => kindBadge(r) },
            { label: "Sale", render: (r) => money(Number(r.sale_amount)) },
            { label: "Commission", render: (r) => `${money(Number(r.commission_amount))} (${r.commission_pct}%)` },
            {
              label: "Status",
              render: (r) => (
                <div className="admin-user-cell">
                  <StatusBadge tone={TONE[r.status] ?? "neutral"}>{commissionStatusLabel(r.status)}</StatusBadge>
                  {r.paid_at && <span className="text-xs text-muted">Paid {fmtDate(r.paid_at)}</span>}
                  {r.status === "paid" && r.note && <span className="text-xs text-muted">Ref: {r.note}</span>}
                </div>
              ),
            },
          ]}
          drawer={(r) => {
            const source = r.source_sale_id ? ctx.sales.find((x) => x.id === r.source_sale_id) : null;
            const soldBy = r.earned_from_id ? ctx.team.find((t) => t.id === r.earned_from_id)?.name ?? (isFranchiseSale(r) ? "A sales member in your area" : "A team member") : null;
            return {
              title: r.item_label,
              sub: (
                <>
                  <StatusBadge tone={TONE[r.status] ?? "neutral"}>{commissionStatusLabel(r.status)}</StatusBadge>
                  {kindBadge(r, "Direct sale")}
                </>
              ),
              body: (
                <>
                  <DetailSection title="Sale">
                    <DetailList
                      items={[
                        { label: "Sale amount", value: money(Number(r.sale_amount)) },
                        { label: "Customer", value: r.customer_name || "—" },
                        { label: "Website", value: r.source === "onsite" ? "On-site Service Website" : "BrandGills AI Platform" },
                        { label: "Product type", value: humanize(r.item_type) },
                        { label: "Sold by", value: soldBy ?? "You" },
                        { label: "Recorded", value: fmtDate(r.created_at) },
                        { label: "Note", value: r.note || null },
                      ]}
                    />
                  </DetailSection>
                  <DetailSection title="Your commission">
                    <DetailList
                      items={[
                        { label: "Rate", value: `${r.commission_pct}%` },
                        { label: "Amount", value: money(Number(r.commission_amount)) },
                        { label: "Status", value: commissionStatusLabel(r.status) },
                        { label: "Completed on", value: r.approved_at ? fmtDate(r.approved_at) : null },
                        { label: "Paid on", value: r.paid_at ? fmtDate(r.paid_at) : null },
                        { label: "From sale", value: source ? source.item_label : null },
                      ]}
                    />
                  </DetailSection>
                  <DetailSection title="Progress">
                    <ol className="drw-steps">
                      <li className="done">Recorded · {fmtDate(r.created_at)}</li>
                      <li className={r.approved_at || r.status === "paid" ? "done" : r.status === "rejected" || r.status === "cancelled" ? "bad" : ""}>
                        {r.status === "rejected" ? "Rejected by BrandGills" : r.status === "cancelled" ? "Cancelled" : r.approved_at ? `Completed · ${fmtDate(r.approved_at)}` : "Waiting for BrandGills approval"}
                      </li>
                      <li className={r.status === "paid" ? "done" : ""}>{r.paid_at ? `Paid · ${fmtDate(r.paid_at)}` : "Payout"}</li>
                    </ol>
                  </DetailSection>
                </>
              ),
            };
          }}
        />
        <Pagination basePath="/sales/commissions" values={params} page={page} pageSize={PAGE_SIZE} total={list.length} />
      </div>
    </div>
  );
}
