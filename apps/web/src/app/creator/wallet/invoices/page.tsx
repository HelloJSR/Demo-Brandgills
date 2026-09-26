import Link from "next/link";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { getCreatorInvoices } from "@/lib/invoices";
import { fmtCurrencyLocalized } from "@/lib/currency";
import { fmtDate } from "@/lib/format";
import { Icon } from "@/components/icons/Icon";

// Creator → Wallet → Invoices: one invoice per released payout.
export default async function CreatorInvoicesPage() {
  const profile = await getCurrentProfile();
  const invoices = await getCreatorInvoices(profile.id);
  const money = (n: number) => fmtCurrencyLocalized(n, profile.country);
  const totals = invoices.reduce((t, i) => ({ gross: t.gross + i.gross, fee: t.fee + i.fee, net: t.net + i.net }), { gross: 0, fee: 0, net: 0 });

  return (
    <div className="inv-page">
      <div className="breadcrumb">
        <Link className="bc-link" href="/creator/wallet">
          Wallet
        </Link>
        <Icon name="chevronRight" size={11} />
        <span>Invoices</span>
      </div>

      <div className="inv-summary">
        <div>
          <span>Total billed</span>
          <b>{money(totals.gross)}</b>
        </div>
        <div>
          <span>Platform fees</span>
          <b>{money(totals.fee)}</b>
        </div>
        <div className="gold">
          <span>Received</span>
          <b>{money(totals.net)}</b>
        </div>
        <div>
          <span>Invoices</span>
          <b>{invoices.length}</b>
        </div>
      </div>

      <div className="table-wrap">
        {invoices.length === 0 ? (
          <div className="inv-empty">
            <Icon name="wallet" size={22} />
            <b>No invoices yet</b>
            <span>An invoice is created automatically every time a brand releases your payout.</span>
          </div>
        ) : (
          <table className="dtable">
            <thead>
              <tr>
                <th>Invoice</th>
                <th>Brand</th>
                <th>Collaboration</th>
                <th>Date</th>
                <th>Amount</th>
                <th>Received</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {invoices.map((i) => (
                <tr key={i.id}>
                  <td className="cell-primary">{i.number}</td>
                  <td>{i.brandName}</td>
                  <td>{i.title}</td>
                  <td>{fmtDate(i.issuedAt)}</td>
                  <td>{money(i.gross)}</td>
                  <td className="cell-primary">{money(i.net)}</td>
                  <td>
                    <Link href={`/creator/wallet/invoices/${i.id}`} className="btn btn-secondary btn-sm">
                      View
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
