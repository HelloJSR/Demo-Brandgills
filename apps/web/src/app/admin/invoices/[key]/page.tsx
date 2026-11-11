import Link from "next/link";
import { notFound } from "next/navigation";
import { getPlatformInvoice, taxSplit, INVOICE_KIND_LABEL } from "@/lib/admin/invoices";
import { displayName, getProfilesMap } from "@/lib/admin/data";
import { getPlatformSettings } from "@/lib/platform-settings";
import { fmtDate } from "@/lib/format";
import { Icon } from "@/components/icons/Icon";
import { PrintButton } from "@/components/wallet/PrintButton";
import { getAdminMoney } from "@/lib/admin/money";

// One printable platform tax invoice (Print → Save as PDF makes the file).
export default async function AdminInvoicePage({ params }: { params: Promise<{ key: string }> }) {
  const { fmtAdmin, ADMIN_CURRENCY_CODE } = await getAdminMoney();
  const { key } = await params;
  const inv = await getPlatformInvoice(key);
  if (!inv) notFound();
  const [{ billing, general, branding }, people] = await Promise.all([getPlatformSettings(), getProfilesMap([inv.profileId])]);
  const buyer = people.get(inv.profileId);
  const { net, tax } = taxSplit(inv.grossInr, billing.tax_pct);
  const seller = billing.company_name || general.platform_name || "BrandGills";

  return (
    <div className="inv-page">
      <div className="inv-toolbar no-print">
        <Link href="/admin/invoices" className="btn btn-secondary btn-sm">
          <Icon name="chevronLeft" size={13} /> All invoices
        </Link>
        <PrintButton />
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
            <small>Tax invoice</small>
          </div>
          <div className="inv-doc-meta">
            <h1>Invoice</h1>
            <div>
              <span>Invoice no.</span>
              <b>{inv.number}</b>
            </div>
            <div>
              <span>Date</span>
              <b>{fmtDate(inv.date)}</b>
            </div>
            <div>
              <span>Status</span>
              <b className="inv-paid">Paid</b>
            </div>
          </div>
        </header>

        <section className="inv-parties">
          <div>
            <span>From</span>
            <b>{seller}</b>
            {billing.address && <small style={{ whiteSpace: "pre-line" }}>{billing.address}</small>}
            {billing.tax_id && <small>Tax no. {billing.tax_id}</small>}
          </div>
          <div>
            <span>Billed to</span>
            <b>{displayName(buyer)}</b>
            {buyer?.username && <small>@{buyer.username.replace(/^@/, "")}</small>}
            {buyer?.account_type && <small style={{ textTransform: "capitalize" }}>{buyer.account_type}</small>}
          </div>
        </section>

        <table className="inv-lines">
          <thead>
            <tr>
              <th>Description</th>
              <th>Amount ({ADMIN_CURRENCY_CODE})</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>
                <b>{INVOICE_KIND_LABEL[inv.kind]}</b>
                <small>{inv.description}</small>
              </td>
              <td>{fmtAdmin(net)}</td>
            </tr>
            <tr className="muted">
              <td>VAT / GST ({billing.tax_pct}%)</td>
              <td>{fmtAdmin(tax)}</td>
            </tr>
          </tbody>
          <tfoot>
            <tr>
              <td>Total paid</td>
              <td>{fmtAdmin(inv.grossInr)}</td>
            </tr>
          </tfoot>
        </table>

        <footer className="inv-foot">
          <p>
            {inv.kind === "commission"
              ? "Service fee withheld from the collaboration payout for secure payments, contracts and payment processing."
              : "Paid to the platform at the time of purchase."}{" "}
            Prices include tax.
          </p>
          <p>Amounts are shown in {ADMIN_CURRENCY_CODE}. This invoice was generated automatically and does not need a signature.</p>
        </footer>
      </article>
    </div>
  );
}
