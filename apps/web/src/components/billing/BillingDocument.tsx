import Link from "next/link";
import { notFound } from "next/navigation";
import { Icon } from "@/components/icons/Icon";
import { PrintButton } from "@/components/wallet/PrintButton";
import { AutoPrint } from "@/components/billing/AutoPrint";
import { getBillingOverview } from "@/lib/billing";
import { taxSplit } from "@/lib/admin/invoices";
import { getPlatformSettings } from "@/lib/platform-settings";
import { currencyForCountry, fmtCurrencyLocalized } from "@/lib/currency";
import { fmtDate } from "@/lib/format";
import type { Profile } from "@brandgills/shared";

// One printable document for any line of the billing history: a tax invoice
// for what BrandGills sells (memberships, credit packs), a receipt for money
// moving in the wallet (top-ups, secured funds, payouts, refunds). Print →
// "Save as PDF" makes the file. Only ever reads the signed-in account's own rows.
export async function BillingDocument({ profile, portal, id, autoPrint }: { profile: Profile; portal: "brand" | "creator"; id: string; autoPrint?: boolean }) {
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

  return (
    <div className="inv-page">
      {autoPrint && <AutoPrint />}
      <div className="inv-toolbar no-print">
        <Link href={`/${portal}/billing`} className="btn btn-secondary btn-sm">
          <Icon name="chevronLeft" size={13} /> Billing
        </Link>
        <PrintButton label="Download PDF" />
      </div>

      <article className="inv-doc">
        <header className="inv-doc-head">
          <div>
            {branding.logo_url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={branding.logo_url} alt="" style={{ height: 40, borderRadius: 8 }} />
            ) : (
              <div className="inv-logo">
                {general.platform_name || "BrandGills"}
                <span>.</span>
              </div>
            )}
            <small>{isInvoice ? "Tax invoice" : "Payment receipt"}</small>
          </div>
          <div className="inv-doc-meta">
            <h1>{isInvoice ? "Invoice" : "Receipt"}</h1>
            <div>
              <span>{isInvoice ? "Invoice no." : "Receipt no."}</span>
              <b>{row.doc.number}</b>
            </div>
            <div>
              <span>Date</span>
              <b>{fmtDate(row.date)}</b>
            </div>
            <div>
              <span>Status</span>
              <b className="inv-paid">{row.status}</b>
            </div>
          </div>
        </header>

        <section className="inv-parties">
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
            {profile.country && <small>{profile.country}</small>}
          </div>
        </section>

        <table className="inv-lines">
          <thead>
            <tr>
              <th>Description</th>
              <th>Amount ({currency.code})</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>
                <b>{row.title}</b>
                <small>{row.description}</small>
              </td>
              <td>{money(isInvoice ? net : gross)}</td>
            </tr>
            {isInvoice && (
              <tr className="muted">
                <td>VAT / GST ({billing.tax_pct}%)</td>
                <td>{money(tax)}</td>
              </tr>
            )}
            {!isInvoice && row.feeInr ? (
              <tr className="muted">
                <td>BrandGills platform fee already deducted{row.invoice ? ` (invoice ${row.invoice})` : ""}</td>
                <td>{money(row.feeInr)}</td>
              </tr>
            ) : null}
          </tbody>
          <tfoot>
            <tr>
              <td>{isInvoice ? "Total paid" : incoming ? "Amount received in wallet" : "Amount debited from wallet"}</td>
              <td>{money(gross)}</td>
            </tr>
          </tfoot>
        </table>

        <footer className="inv-foot">
          {!isInvoice && (
            <p>
              {viaRazorpay ? "Paid online through Razorpay" : "Recorded in your BrandGills wallet"}
              {paymentRef ? ` · payment reference ${paymentRef}` : ""}.
            </p>
          )}
          {isInvoice && <p>Paid to the platform at the time of purchase. Prices include tax.</p>}
          <p>
            Amounts are shown in {currency.code}. This {isInvoice ? "invoice" : "receipt"} was generated automatically and does not need a signature.
          </p>
        </footer>
      </article>
    </div>
  );
}
