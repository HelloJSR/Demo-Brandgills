import Link from "next/link";
import { notFound } from "next/navigation";
import { Icon } from "@/components/icons/Icon";
import { PrintButton } from "@/components/wallet/PrintButton";
import { DownloadPdfButton } from "@/components/billing/DownloadPdfButton";
import { getBillingOverview } from "@/lib/billing";
import { taxSplit } from "@/lib/admin/invoices";
import { getPlatformSettings } from "@/lib/platform-settings";
import { currencyForCountry, fmtCurrencyLocalized } from "@/lib/currency";
import { fmtDate } from "@/lib/format";
import type { Profile } from "@brandgills/shared";

// One document for any line of the billing history: a tax invoice for what
// BrandGills sells (memberships, credit packs), a receipt for money moving in
// the wallet (top-ups, secured funds, payouts, refunds). It downloads as a PDF
// file and can also be printed. Only ever reads the signed-in account's own rows.
export async function BillingDocument({ profile, portal, id, autoDownload }: { profile: Profile; portal: "brand" | "creator"; id: string; autoDownload?: boolean }) {
  const [overview, settings] = await Promise.all([getBillingOverview(profile.id), getPlatformSettings()]);
  const row = overview.rows.find((r) => r.id === id);
  if (!row || !row.doc) notFound();

  const { billing, general, branding } = settings;
  const money = (inr: number) => fmtCurrencyLocalized(Math.abs(inr), profile.country);
  const currency = currencyForCountry(profile.country);
  const seller = billing.company_name || general.platform_name || "BrandGills";
  const buyer = profile.business_name || profile.full_name || profile.username || "Account holder";
  const isInvoice = row.doc.type === "invoice";
  const gross = Math.abs(row.amountInr);
  const { net, tax } = taxSplit(gross, billing.tax_pct);
  const paymentRef = /pay_[A-Za-z0-9]+/.exec(row.description)?.[0] ?? null;
  const viaRazorpay = /razorpay/i.test(row.description);
  const incoming = row.amountInr >= 0;
  const accountId = `BG-${profile.id.replace(/-/g, "").slice(0, 8).toUpperCase()}`;
  const method = isInvoice ? "Paid online" : viaRazorpay ? "Razorpay" : "BrandGills wallet";
  const totalLabel = isInvoice ? "Total paid" : incoming ? "Amount received" : "Amount debited";

  return (
    <div className="bd-page">
      <div className="bd-toolbar no-print">
        <Link href={`/${portal}/billing`} className="btn btn-secondary btn-sm">
          <Icon name="chevronLeft" size={13} /> Billing
        </Link>
        <div className="bd-toolbar-actions">
          <PrintButton label="Print" />
          <DownloadPdfButton targetId="bd-doc" filename={row.doc.number} auto={autoDownload} />
        </div>
      </div>

      <article className="bd-doc" id="bd-doc">
        <div className="bd-band" />
        <div className="bd-body">
          <header className="bd-head">
            <div className="bd-brand">
              {branding.logo_url ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={branding.logo_url} alt="" crossOrigin="anonymous" style={{ height: 44, borderRadius: 8 }} />
              ) : (
                <div className="bd-logo">
                  {general.platform_name || "BrandGills"}
                  <span>.</span>
                </div>
              )}
              <small>{isInvoice ? "Tax invoice" : "Payment receipt"}</small>
            </div>
            <div className="bd-title">
              <h1>{isInvoice ? "INVOICE" : "RECEIPT"}</h1>
              <span className="bd-stamp">{row.status}</span>
            </div>
          </header>

          <section className="bd-facts">
            <div>
              <span>{isInvoice ? "Invoice no." : "Receipt no."}</span>
              <b>{row.doc.number}</b>
            </div>
            <div>
              <span>Date</span>
              <b>{fmtDate(row.date)}</b>
            </div>
            <div>
              <span>Payment</span>
              <b>{method}</b>
            </div>
            <div>
              <span>Currency</span>
              <b>{currency.code}</b>
            </div>
          </section>

          <section className="bd-parties">
            <div>
              <span>{isInvoice ? "From" : "Issued by"}</span>
              <b>{seller}</b>
              {billing.address && <small style={{ whiteSpace: "pre-line" }}>{billing.address}</small>}
              {billing.tax_id && <small>Tax no. {billing.tax_id}</small>}
            </div>
            <div>
              <span>{isInvoice ? "Billed to" : incoming ? "Received for" : "Paid by"}</span>
              <b>{buyer}</b>
              {profile.username && <small>@{profile.username.replace(/^@/, "")}</small>}
              <small>Account {accountId}</small>
              {profile.country && <small>{profile.country}</small>}
            </div>
          </section>

          <table className="bd-lines">
            <thead>
              <tr>
                <th>Description</th>
                <th className="n">Qty</th>
                <th className="n">Amount ({currency.code})</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>
                  <b>{row.title}</b>
                  <small>{row.description}</small>
                </td>
                <td className="n">1</td>
                <td className="n">{money(isInvoice ? net : gross)}</td>
              </tr>
            </tbody>
          </table>

          <div className="bd-totals">
            {isInvoice && (
              <>
                <div>
                  <span>Subtotal</span>
                  <b>{money(net)}</b>
                </div>
                <div>
                  <span>VAT / GST ({billing.tax_pct}%)</span>
                  <b>{money(tax)}</b>
                </div>
              </>
            )}
            {!isInvoice && row.feeInr ? (
              <div>
                <span>Platform fee already deducted</span>
                <b>{money(row.feeInr)}</b>
              </div>
            ) : null}
            <div className="bd-grand">
              <span>{totalLabel}</span>
              <b>{money(gross)}</b>
            </div>
          </div>

          <footer className="bd-foot">
            {!isInvoice && paymentRef && (
              <p>
                <b>Payment reference:</b> {paymentRef}
              </p>
            )}
            {!isInvoice && row.invoice && (
              <p>
                <b>Platform fee invoice:</b> {row.invoice}
              </p>
            )}
            <p>{isInvoice ? "Paid to the platform at the time of purchase. Prices include tax." : "Recorded in your BrandGills account for your records."}</p>
            <p className="bd-thanks">
              Thank you for using {general.platform_name || "BrandGills"}. This {isInvoice ? "invoice" : "receipt"} was generated automatically and does not need a signature.
            </p>
          </footer>
        </div>
      </article>
    </div>
  );
}
