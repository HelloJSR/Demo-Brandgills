import Link from "next/link";
import { notFound } from "next/navigation";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { getCreatorInvoices } from "@/lib/invoices";
import { fmtCurrencyLocalized, currencyForCountry } from "@/lib/currency";
import { fmtDate } from "@/lib/format";
import { Icon } from "@/components/icons/Icon";
import { PrintButton } from "@/components/wallet/PrintButton";
import { BrandLogo } from "@/components/brand/BrandLogo";

// A single printable invoice (the browser's Print → Save as PDF makes the file).
export default async function CreatorInvoicePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const profile = await getCurrentProfile();
  const inv = (await getCreatorInvoices(profile.id)).find((i) => i.id === id);
  if (!inv) notFound();
  const money = (n: number) => fmtCurrencyLocalized(n, profile.country);
  const currency = currencyForCountry(profile.country);

  return (
    <div className="inv-page">
      <div className="inv-toolbar no-print">
        <Link href="/creator/wallet/invoices" className="btn btn-secondary btn-sm">
          <Icon name="chevronLeft" size={13} /> All invoices
        </Link>
        <PrintButton />
      </div>

      <article className="inv-doc">
        <header className="inv-doc-head">
          <div>
            <div className="inv-logo">
              <BrandLogo tone="onLight" />
            </div>
            <small>Issued through BrandGills secure payments</small>
          </div>
          <div className="inv-doc-meta">
            <h1>Invoice</h1>
            <div>
              <span>Invoice no.</span>
              <b>{inv.number}</b>
            </div>
            <div>
              <span>Date</span>
              <b>{fmtDate(inv.issuedAt)}</b>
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
            <b>{profile.full_name || profile.username}</b>
            {profile.username && <small>@{profile.username.replace(/^@/, "")}</small>}
            {profile.country && <small>{profile.country}</small>}
          </div>
          <div>
            <span>Billed to</span>
            <b>{inv.brandName}</b>
            <small>via BrandGills</small>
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
                <b>{inv.title}</b>
                {inv.deliverables && <small>{inv.deliverables.split("\n\n")[0]}</small>}
                {inv.platform && <small>Platform: {inv.platform}</small>}
              </td>
              <td>{money(inv.gross)}</td>
            </tr>
            <tr className="muted">
              <td>BrandGills platform fee ({inv.feePct}%)</td>
              <td>− {money(inv.fee)}</td>
            </tr>
          </tbody>
          <tfoot>
            <tr>
              <td>Paid to creator</td>
              <td>{money(inv.net)}</td>
            </tr>
          </tfoot>
        </table>

        <footer className="inv-foot">
          <p>
            Payment was secured by BrandGills and released to the creator&apos;s wallet after the brand approved the content. Reference:
            collaboration {inv.collaborationId.slice(0, 8).toUpperCase()}.
          </p>
          <p>Amounts are shown in {currency.code}. This invoice was generated automatically and does not need a signature.</p>
        </footer>
      </article>
    </div>
  );
}
