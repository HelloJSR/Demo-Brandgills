import "../../finance.css";
import Link from "next/link";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { getCreatorEarnings } from "@/lib/creator-earnings";
import { getPlatformSettings } from "@/lib/platform-settings";
import { fmtCurrencyLocalized } from "@/lib/currency";
import { PageHeader } from "@/components/ui/PageHeader";
import { EarningsTable } from "@/components/finance/EarningsTable";

// Finance → My Earnings: every payment and barter reward a creator has earned.
export default async function CreatorEarningsPage() {
  const profile = await getCurrentProfile();
  const [e, settings] = await Promise.all([getCreatorEarnings(profile.id), getPlatformSettings()]);
  const money = (n: number) => fmtCurrencyLocalized(n, profile.country);
  const fee = settings.commission.default_pct;
  return (
    <div>
      <PageHeader
        title="My Earnings"
        sub="Every payment from your collaborations: what is held for you, what reached your wallet and what you withdrew. Barter rewards are listed too."
        actions={
          <Link href="/creator/wallet" className="btn btn-gold">
            Withdraw from Wallet
          </Link>
        }
      />
      <div className="fin-kpis">
        <div className="card fin-kpi">
          <span>Total earned</span>
          <b>{money(e.totalEarned)}</b>
          <small>Paid into your wallet</small>
        </div>
        <div className="card fin-kpi">
          <span>Held in escrow</span>
          <b>{money(e.inEscrow)}</b>
          <small>Released when the brand approves your content</small>
        </div>
        <div className="card fin-kpi">
          <span>Available now</span>
          <b>{money(profile.wallet_balance ?? 0)}</b>
          <small>{fee > 0 ? `${fee}% platform fee when you withdraw` : "Ready to withdraw"}</small>
        </div>
        <div className="card fin-kpi">
          <span>Withdrawn</span>
          <b>{money(e.withdrawn)}</b>
          <small>{e.withdrawalPending > 0 ? `${money(e.withdrawalPending)} on its way` : "Paid to your bank"}</small>
        </div>
        <div className="card fin-kpi">
          <span>Barter rewards</span>
          <b>{e.rows.filter((r) => r.status === "Barter reward").length}</b>
          <small>Products and services received</small>
        </div>
      </div>
      <EarningsTable rows={e.rows} country={profile.country} />
    </div>
  );
}
