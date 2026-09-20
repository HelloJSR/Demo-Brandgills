import Link from "next/link";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { getBrandPayments } from "@/lib/payments-data";
import { PageHeader } from "@/components/ui/PageHeader";
import { MetricCard } from "@/components/dashboard/MetricCard";
import { PaymentsBoard } from "@/components/payments/PaymentsBoard";
import { fmtCurrencyLocalized } from "@/lib/currency";

export default async function BrandPaymentsPage() {
  const profile = await getCurrentProfile();
  const payments = await getBrandPayments(profile.id);

  const escrowLocked = payments.filter((p) => p.paymentStatus === "Escrow Funded").reduce((s, p) => s + p.amount, 0);
  const released = payments.filter((p) => p.paymentStatus === "Released").reduce((s, p) => s + (p.releasedAmount ?? 0), 0);
  const pendingCount = payments.filter((p) => p.paymentStatus === "Pending").length;

  return (
    <div>
      <PageHeader
        title="Payments"
        sub="Agreed amounts, payment status and transaction history for every collaboration."
        actions={
          <Link href="/brand/wallet" className="btn btn-secondary">
            Full Wallet Ledger
          </Link>
        }
      />

      <div className="grid grid-3 mb-16">
        <MetricCard label="Escrow Currently Locked" value={fmtCurrencyLocalized(escrowLocked, profile.country)} icon="lock" />
        <MetricCard label="Total Released to Creators" value={fmtCurrencyLocalized(released, profile.country)} icon="wallet" />
        <MetricCard label="Awaiting Escrow Funding" value={pendingCount} icon="clock" />
      </div>

      <div className="card">
        <PaymentsBoard payments={payments} country={profile.country} />
      </div>
    </div>
  );
}
