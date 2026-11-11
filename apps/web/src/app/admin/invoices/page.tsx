import Link from "next/link";
import { PageHeader } from "@/components/ui/PageHeader";
import { DataTable } from "@/components/ui/DataTable";
import { MetricCard } from "@/components/dashboard/MetricCard";
import { ExportCsvButton } from "@/components/ui/ExportCsvButton";
import { FilterBar, Pagination } from "@/components/admin/AdminUi";
import { PAGE_SIZE, dateRange, displayName, getProfilesMap, humanize, pageFrom } from "@/lib/admin/data";
import { getLocationScope } from "@/lib/admin/location";
import { getPlatformInvoices, getRefunds, taxSplit, INVOICE_KINDS, INVOICE_KIND_LABEL, type InvoiceKind, type PlatformInvoice, type RefundRow } from "@/lib/admin/invoices";
import { getPlatformSettings } from "@/lib/platform-settings";
import { resolveInvoiceFormat } from "@/lib/invoice-format";
import { fmtDateTime } from "@/lib/format";
import { getAdminMoney } from "@/lib/admin/money";

type Search = { view?: string; kind?: string; from?: string; to?: string; page?: string };

// §4.18 "Monitor … payments, refunds, commissions, payouts, invoices".
export default async function AdminInvoicesPage({ searchParams }: { searchParams: Promise<Search> }) {
  const { fmtAdmin, toAdmin, ADMIN_CURRENCY_CODE, moneyIcon } = await getAdminMoney();
  const params = await searchParams;
  const view = params.view === "refunds" ? "refunds" : "invoices";
  const kind = INVOICE_KINDS.includes(params.kind as InvoiceKind) ? (params.kind as InvoiceKind) : null;
  const page = pageFrom(params.page);
  const range = dateRange(params.from, params.to);
  const settings = await getPlatformSettings();

  const geo = await getLocationScope();
  const [invoices, refunds] = await Promise.all([view === "invoices" ? getPlatformInvoices(range, kind, geo) : Promise.resolve([]), view === "refunds" ? getRefunds(range, geo) : Promise.resolve([])]);
  const list: (PlatformInvoice | RefundRow)[] = view === "invoices" ? invoices : refunds;
  const pageRows = list.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const people = await getProfilesMap(pageRows.map((r) => r.profileId));

  const gross = invoices.reduce((s, r) => s + r.grossInr, 0);
  const taxPct = resolveInvoiceFormat(settings, null).effectiveTaxPct;
  const { tax } = taxSplit(gross, taxPct);
  const walletRefunds = refunds.filter((r) => r.ledger === "wallet");
  const creditRefunds = refunds.filter((r) => r.ledger === "credits");
  const tabHref = (v: string) => `/admin/invoices?${new URLSearchParams(Object.fromEntries(Object.entries({ view: v, from: params.from, to: params.to }).filter((e): e is [string, string] => !!e[1])))}`;

  return (
    <div>
      <PageHeader
        title="Invoices & Refunds"
        sub="Every platform sale (credit packs, memberships, commission) as a numbered invoice, plus all refunds issued."
        actions={
          <>
            <Link href="/admin/invoices/settings" className="btn btn-gold">
              Invoice Settings
            </Link>
            <Link href="/admin/settings/billing" className="btn btn-secondary">
              Billing details
            </Link>
          </>
        }
      />

      <div className="grid grid-4 mb-16">
        {view === "invoices" ? (
          <>
            <MetricCard label="Invoiced (incl. tax)" value={fmtAdmin(gross)} icon={moneyIcon} note={`${invoices.length} invoices`} />
            <MetricCard label={taxPct ? `Tax (${taxPct}%)` : "Tax"} value={fmtAdmin(tax)} icon="list" note={taxPct ? "Included in the invoiced amount" : "Not charged (Invoice Settings)"} />
            <MetricCard label="Net revenue" value={fmtAdmin(gross - tax)} icon="trendUp" />
            <MetricCard label="Seller" value={resolveInvoiceFormat(settings, null).company} icon="building" note={taxPct && settings.billing.tax_id ? `Tax no. ${settings.billing.tax_id}` : "Set in Invoice Settings"} />
          </>
        ) : (
          <>
            <MetricCard label="Money refunded" value={fmtAdmin(walletRefunds.reduce((s, r) => s + r.amount, 0))} icon="refresh" note={`${walletRefunds.length} wallet refunds`} />
            <MetricCard label="Secured-funds refunds" value={fmtAdmin(walletRefunds.filter((r) => r.type === "escrow_refund").reduce((s, r) => s + r.amount, 0))} icon="lock" />
            <MetricCard label="Reversed withdrawals" value={String(walletRefunds.filter((r) => r.type === "withdrawal_reversal").length)} icon="wallet" />
            <MetricCard label="AI credits refunded" value={String(creditRefunds.reduce((s, r) => s + r.amount, 0))} icon="ai" note="Failed generations" />
          </>
        )}
      </div>

      <div className="tabs">
        <Link href={tabHref("invoices")} className={`tab-item${view === "invoices" ? " active" : ""}`}>
          Invoices
        </Link>
        <Link href={tabHref("refunds")} className={`tab-item${view === "refunds" ? " active" : ""}`}>
          Refunds
        </Link>
      </div>

      <div className="table-wrap">
        {view === "invoices" ? (
          <>
            <FilterBar
              basePath="/admin/invoices"
              values={params}
              hidden={{ view }}
              dates
              selects={[{ name: "kind", label: "Type", options: INVOICE_KINDS.map((k) => ({ value: k, label: INVOICE_KIND_LABEL[k] })) }]}
              right={
                <ExportCsvButton
                  filename="brandgills-invoices.csv"
                  headers={["Invoice", "Date", "Billed to", "Type", "Description", `Net (${ADMIN_CURRENCY_CODE})`, `Tax (${ADMIN_CURRENCY_CODE})`, `Total (${ADMIN_CURRENCY_CODE})`]}
                  rows={(pageRows as PlatformInvoice[]).map((r) => {
                    const s = taxSplit(r.grossInr, taxPct);
                    return [r.number, fmtDateTime(r.date), displayName(people.get(r.profileId)), INVOICE_KIND_LABEL[r.kind], r.description, toAdmin(s.net), toAdmin(s.tax), toAdmin(r.grossInr)];
                  })}
                />
              }
            />
            <DataTable<PlatformInvoice>
              rows={pageRows as PlatformInvoice[]}
              emptyTitle="No invoices"
              emptyDesc="Credit pack, membership and commission sales show up here."
              columns={[
                {
                  label: "Invoice",
                  render: (r) => (
                    <Link className="link" href={`/admin/invoices/${r.key}`}>
                      {r.number}
                    </Link>
                  ),
                },
                { label: "Date", render: (r) => fmtDateTime(r.date), nowrap: true },
                {
                  label: "Billed to",
                  render: (r) => (
                    <Link className="link" href={`/admin/users/${r.profileId}`}>
                      {displayName(people.get(r.profileId))}
                    </Link>
                  ),
                },
                { label: "Type", render: (r) => INVOICE_KIND_LABEL[r.kind] },
                { label: "Description", render: (r) => r.description },
                { label: "Total", render: (r) => fmtAdmin(r.grossInr), align: "right" as const, nowrap: true },
              ]}
            />
          </>
        ) : (
          <>
            <FilterBar basePath="/admin/invoices" values={params} hidden={{ view }} dates />
            <DataTable<RefundRow>
              rows={pageRows as RefundRow[]}
              emptyTitle="No refunds"
              emptyDesc="Secured-funds refunds, admin refunds, reversed withdrawals and AI credit refunds show up here."
              columns={[
                { label: "Date", render: (r) => fmtDateTime(r.date), nowrap: true },
                {
                  label: "Account",
                  render: (r) => (
                    <Link className="link" href={`/admin/users/${r.profileId}`}>
                      {displayName(people.get(r.profileId))}
                    </Link>
                  ),
                },
                { label: "Type", render: (r) => humanize(r.type) },
                {
                  label: "Reason",
                  render: (r) =>
                    r.collaborationId ? (
                      <Link className="link" href={`/admin/collaborations/${r.collaborationId}`}>
                        {r.description}
                      </Link>
                    ) : (
                      r.description
                    ),
                },
                { label: "Amount", render: (r) => <span className="admin-amount-in">+{r.ledger === "wallet" ? fmtAdmin(r.amount) : `${r.amount} credits`}</span>, align: "right" as const, nowrap: true },
              ]}
            />
          </>
        )}
        <Pagination basePath="/admin/invoices" values={{ ...params, view }} page={page} pageSize={PAGE_SIZE} total={list.length} />
      </div>
    </div>
  );
}
