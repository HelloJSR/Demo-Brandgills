import { requireRole } from "@/lib/auth/require-role";
import { PageHeader } from "@/components/ui/PageHeader";
import { FilterBar, SectionCard, StatusBadge } from "@/components/admin/AdminUi";
import { dateRange } from "@/lib/admin/data";
import { MetricCard } from "@/components/dashboard/MetricCard";
import { DataTable } from "@/components/ui/DataTable";
import { SalesPayoutForm } from "@/components/sales/SalesPayoutForm";
import { SalesPayoutRequestCard } from "@/components/sales/SalesPayoutRequestCard";
import { getSalesPayoutOverview } from "@/lib/sales-payouts";
import { fmtCurrencyLocalized } from "@/lib/currency";
import { fmtDate } from "@/lib/format";
import { maskIban } from "@/lib/iban";

// Sales → Payouts: request a withdrawal of approved commission, where it is paid
// (bank / IBAN), and every request with its status.
export default async function SalesPayoutsPage({ searchParams }: { searchParams: Promise<{ from?: string; to?: string; range?: string }> }) {
  const me = await requireRole("sales");
  const params = await searchParams;
  const { fromIso, toIso } = dateRange(params.from, params.to);
  const payout = await getSalesPayoutOverview(me.id);
  // Payouts are personal: always in the member's own currency.
  const money = (n: number) => fmtCurrencyLocalized(n, me.country);
  const hasPending = payout.requests.some((r) => r.status === "pending");
  const underMinimum = payout.minimum > 0 && payout.available < payout.minimum;
  const canRequest = payout.ready && !!me.payout_method && !hasPending && payout.available > 0 && !underMinimum && payout.net > 0;
  const paidOut = payout.requests.filter((r) => r.status === "paid").reduce((n, r) => n + Number(r.net_amount), 0);
  const method =
    me.payout_method === "bank"
      ? `Bank ····${(me.payout_bank_account ?? "").slice(-4)}${me.payout_bank_ifsc ? ` · ${me.payout_bank_ifsc}` : ""}`
      : me.payout_method === "iban"
        ? `IBAN ${maskIban(me.payout_iban)}`
        : null;

  return (
    <div>
      <PageHeader title="Payouts" sub="Withdraw your approved commission, choose where it's paid, and follow every request." />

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

      <div className="grid grid-3 mb-16">
        <MetricCard label="Available to withdraw" value={money(payout.available)} icon="wallet" note={payout.fee > 0 ? `You receive ${money(payout.net)} after the fee` : "Approved and not yet requested"} />
        <MetricCard label="In a request" value={money(payout.inRequest)} icon="clock" note={hasPending ? "Waiting for BrandGills" : "Nothing waiting"} />
        <MetricCard label="Paid out" value={money(paidOut)} icon="checkCircle" note={`${payout.requests.filter((r) => r.status === "paid").length} payout${payout.requests.filter((r) => r.status === "paid").length === 1 ? "" : "s"}`} />
      </div>

      <div className="adm-grid adm-grid-2-1">
        <SectionCard title="Payout requests" flush>
          <FilterBar basePath="/sales/payouts" values={params} dates />
          <DataTable
            rows={payout.requests.filter((r) => (!fromIso || r.requested_at >= fromIso) && (!toIso || r.requested_at <= toIso))}
            emptyTitle="No payout requests yet"
            emptyDesc="When commission is approved, request it from the card above."
            columns={[
              { label: "Requested", render: (r) => fmtDate(r.requested_at), nowrap: true },
              { label: "Amount", render: (r) => money(Number(r.amount)), align: "right" as const, nowrap: true },
              { label: "Fee", render: (r) => (Number(r.platform_fee) > 0 ? money(Number(r.platform_fee)) : "—"), align: "right" as const, nowrap: true },
              { label: "You receive", render: (r) => <b>{money(Number(r.net_amount))}</b>, align: "right" as const, nowrap: true },
              {
                label: "Status",
                render: (r) => <StatusBadge tone={r.status === "paid" ? "success" : r.status === "rejected" ? "danger" : "warning"}>{r.status === "pending" ? "Waiting for BrandGills" : r.status === "paid" ? "Paid" : "Declined"}</StatusBadge>,
              },
              { label: "Note", render: (r) => r.admin_note || (r.processed_at ? fmtDate(r.processed_at) : "—") },
            ]}
          />
        </SectionCard>
        <SectionCard title="Where you're paid">
          <p className="text-xs text-muted mb-12">{method ? `Currently: ${method}` : "Add where you'd like approved commissions paid. You can request a payout once this is saved."}</p>
          <SalesPayoutForm profile={me} />
        </SectionCard>
      </div>
    </div>
  );
}
