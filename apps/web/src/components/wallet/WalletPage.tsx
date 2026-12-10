import { BankTransferTopup, type BankTopupRow } from "@/components/wallet/BankTransferTopup";
import { bankAccountOf } from "@/lib/bank-account";
import Link from "next/link";
import { Icon } from "@/components/icons/Icon";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { DataTable } from "@/components/ui/DataTable";
import { BuyCreditsForm } from "@/components/wallet/BuyCreditsForm";
import { FundEscrowForm } from "@/components/wallet/FundEscrowForm";
import { WithdrawSection } from "@/components/wallet/WithdrawSection";
import { getActor } from "@/lib/workspace";
import { WalletTabs, type WalletTab } from "@/components/wallet/WalletTabs";
import { daysUntil, fmtDate } from "@/lib/format";
import { fmtCurrencyLocalized } from "@/lib/currency";
import { TxHistory } from "@/components/finance/TxHistory";
import { getCreditPackages, getPlatformSettings } from "@/lib/platform-settings";
import { packagesForCountry } from "@/lib/country-pricing";
import { accessRulesFor } from "@/lib/access";
import { stripeConfigured, stripeIsTest } from "@/lib/stripe";
import { expireCredits } from "@/lib/credits";
import { getCreditBuckets } from "@/lib/credit-buckets";
import { CreditWalletCard } from "@/components/wallet/CreditWalletCard";
import { accessCost, type CreditRateSheetItem, type Profile, type WithdrawalRequest } from "@brandgills/shared";
import { planAudiencesFor } from "@/lib/plan-audience";

const WITHDRAWAL_STATUS_TONE: Record<WithdrawalRequest["status"], string> = {
  pending: "warning",
  paid: "success",
  rejected: "danger",
  failed: "danger",
};

interface WalletTxRow {
  id: string;
  type: string;
  description: string;
  amount: number;
  direction: "credit" | "debit";
  created_at: string;
}
interface CreditTxRow {
  id: string;
  type: string;
  description: string;
  amount: number;
  direction: "credit" | "debit";
  created_at: string;
}

/** "wallet": money in and out. "credits": My Credits (buy credits, credit history). */
export async function WalletPage({ view = "wallet" }: { view?: "wallet" | "credits" } = {}) {
  const sessionProfile = await getCurrentProfile();
  // The session copy of the profile is taken before a form on this page runs, so
  // re-read the money fields: a just-saved bank account or a just-made withdrawal
  // shows straight away instead of after the next page load.
  const { data: fresh } = await createAdminClient()
    .from("profiles")
    .select("wallet_balance, payout_method, payout_bank_holder_name, payout_bank_account, payout_bank_ifsc, payout_iban, payout_swift, payout_bank_name")
    .eq("id", sessionProfile.id)
    .maybeSingle<Partial<Profile>>();
  const profile: Profile = fresh ? { ...sessionProfile, ...fresh } : sessionProfile;
  const supabase = await createClient();
  const isCreator = profile.account_type === "creator";
  // Creators withdraw earnings; a brand / agency takes unused money back to its bank (migration 0116).
  // Only the account itself — not a team member or agency working in the workspace.
  const canWithdraw = isCreator || (!(await getActor()) && (profile.account_type === "brand" || profile.account_type === "agency"));
  // Stripe connected? Then top-ups, credit packs and paid plans go through checkout.
  const payments = { enabled: stripeConfigured(), test: stripeIsTest() };
  // Brands: their recent bank-transfer top-ups (migration 0074; none before it is run).
  const { data: bankRows } = isCreator
    ? { data: [] }
    : await supabase.from("bank_topups").select("id, amount_local, currency, reference, status, admin_note, created_at").eq("profile_id", profile.id).order("created_at", { ascending: false }).limit(5);
  const bankTopups: BankTopupRow[] = ((bankRows ?? []) as { id: string; amount_local: number; currency: string; reference: string; status: BankTopupRow["status"]; admin_note: string | null; created_at: string }[]).map((r) => ({
    id: r.id,
    amountLabel: `${r.currency} ${Number(r.amount_local).toLocaleString("en-US", { maximumFractionDigits: 2 })}`,
    reference: r.reference,
    status: r.status,
    dateLabel: new Date(r.created_at).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }),
    adminNote: r.admin_note,
  }));
  // Write off expired credits first so the balance and history below are current.
  const expiry = await expireCredits(profile.id);
  const credits = Math.max(0, (profile.credits ?? 0) - expiry.expired);
  // Plan credits and bought credits, shown apart (lib/credit-buckets.ts).
  const buckets = await getCreditBuckets({ ...profile, credits });
  const [{ data: transactions }, { data: creditTx }, { data: withdrawals }, settings, packages] = await Promise.all([
    supabase
      .from("wallet_transactions")
      .select("id, type, description, amount, direction, created_at")
      .eq("profile_id", profile.id)
      .order("created_at", { ascending: false })
      .limit(500),
    supabase
      .from("credit_transactions")
      .select("id, type, description, amount, direction, created_at")
      .eq("profile_id", profile.id)
      .order("created_at", { ascending: false })
      .limit(500),
    canWithdraw
      ? (async () => {
          // platform_fee / net_amount arrive with migration 0057; read without them until it has run.
          const full = await supabase
            .from("withdrawal_requests")
            .select("id, amount, payout_method, status, admin_note, requested_at, processed_at, platform_fee, net_amount, wallet_transaction_id")
            .eq("creator_id", profile.id)
            .order("requested_at", { ascending: false })
            .limit(50);
          if (!full.error) return full;
          return supabase
            .from("withdrawal_requests")
            .select("id, amount, payout_method, status, admin_note, requested_at, processed_at, wallet_transaction_id")
            .eq("creator_id", profile.id)
            .order("requested_at", { ascending: false })
            .limit(50);
        })()
      : Promise.resolve({ data: [] as WithdrawalRequest[] }),
    getPlatformSettings(),
    getCreditPackages().then((list) => packagesForCountry(list.filter((p) => planAudiencesFor(profile).includes(p.audience ?? "all")), profile.country)),
  ]);
  // Live rate sheet built from the admin's Access Control settings.
  const a = await accessRulesFor(profile.id);
  const chatUnlock: CreditRateSheetItem[] = [];
  const rateSheet: CreditRateSheetItem[] = isCreator
    ? [
        { label: "Reveal the brand on a paid campaign", credits: accessCost(a.brand_identity_paid) },
        { label: "Reveal the brand on a barter campaign", credits: accessCost(a.brand_identity_barter) },
        { label: "Apply to a Campaign", credits: accessCost(a.campaign_apply) },
        ...chatUnlock,
      ]
    : [{ label: "Unlock a Creator (Find Creators / Invite)", credits: accessCost(a.creator_profile) }, ...chatUnlock];
  const membershipDaysLeft = daysUntil(profile.membership_expires_at);
  const membershipActive = membershipDaysLeft !== null;

  const rows = (transactions ?? []) as WalletTxRow[];
  const creditRows = (creditTx ?? []) as CreditTxRow[];
  const withdrawalRows = (withdrawals ?? []) as WithdrawalRequest[];
  // A withdrawal request reserves its amount straight away (so it can't be spent twice) and gives it
  // back if BrandGills declines it. Until then it's shown as "on hold", not as money that has left.
  const pendingWithdrawals = withdrawalRows.filter((r) => r.status === "pending");
  const heldTxIds = new Set(pendingWithdrawals.map((r) => (r as unknown as { wallet_transaction_id?: string | null }).wallet_transaction_id).filter((v): v is string => !!v));
  const onHoldInr = pendingWithdrawals.reduce((s, r) => s + Number(r.amount), 0);

  const balance = fmtCurrencyLocalized(profile.wallet_balance ?? 0, profile.country);
  const withdrawTab: WalletTab = {
    key: "withdraw",
    label: "Withdraw",
    icon: "wallet" as const,
    count: withdrawalRows.filter((r) => r.status === "pending").length,
    content: (
      <>
        <WithdrawSection profile={profile} fee={isCreator ? { pct: settings.commission.default_pct, flatInr: 0 } : undefined} minInr={Math.floor(Number(settings.payouts.min_withdrawal_inr) || 0)} hasPending={pendingWithdrawals.length > 0} />
        {withdrawalRows.length > 0 && (
          <div className="card mb-16">
            <div className="card-header">
              <h3>Withdrawal Requests</h3>
            </div>
            <DataTable
              columns={[
                { label: "Requested", render: (r: WithdrawalRequest) => fmtDate(r.requested_at) },
                { label: "Method", render: (r) => (r.payout_method === "iban" ? "International (IBAN)" : "Bank Account") },
                { label: "Amount", render: (r) => fmtCurrencyLocalized(r.amount, profile.country) },
                { label: "Platform fee", render: (r) => (Number(r.platform_fee) > 0 ? fmtCurrencyLocalized(Number(r.platform_fee), profile.country) : "—") },
                { label: "You receive", render: (r) => fmtCurrencyLocalized(Number(r.net_amount ?? r.amount), profile.country) },
                {
                  label: "Status",
                  render: (r) => <span className={`badge badge-${WITHDRAWAL_STATUS_TONE[r.status] ?? "warning"}`}>{r.status}</span>,
                },
                {
                  label: "Note",
                  render: (r) => r.admin_note || "—",
                },
              ]}
              rows={withdrawalRows}
            />
          </div>
        )}
      </>
    ),
  };
  const tabs: WalletTab[] = [
    ...(isCreator
      ? [
          withdrawTab,
        ]
      : [
          {
            key: "escrow",
            label: "Top up & secured funds",
            icon: "wallet" as const,
            content: (
              <>
                <FundEscrowForm country={profile.country} payments={payments} />
                {settings.billing.bank_iban && <BankTransferTopup account={bankAccountOf(settings)} country={profile.country} recent={bankTopups} />}
              </>
            ),
          },
          ...(canWithdraw ? [withdrawTab] : []),
        ]),
    { key: "credits", label: "Buy credits", icon: "ai", content: <BuyCreditsForm payments={payments} country={profile.country} packages={packages} rateSheet={rateSheet} unlockCost={accessCost(settings.access.creator_profile)} /> },
    {
      key: "history",
      label: "History",
      icon: "list",
      content: (
        <TxHistory
          kind="money"
          country={profile.country}
          title="Wallet Transactions"
          emptyTitle="No transactions yet"
          emptyDesc="Wallet top-ups, secured holds and collaboration payouts will show up here."
          rows={rows.map((r) => ({
            id: r.id,
            date: r.created_at,
            type: heldTxIds.has(r.id) ? "withdrawal_on_hold" : r.type,
            description: heldTxIds.has(r.id) ? "Withdrawal requested — on hold until BrandGills approves it (returned if declined)" : r.description,
            amount: Number(r.amount),
            direction: r.direction,
            note: heldTxIds.has(r.id) ? "on hold" : null,
          }))}
        />
      ),
    },
  ];
  const creditTabs: WalletTab[] = [
    tabs.find((t) => t.key === "credits")!,
    {
      key: "creditHistory",
      label: "Credit history",
      icon: "list",
      content: (
        <TxHistory
          kind="credits"
          country={profile.country}
          title="Credit History"
          emptyTitle="No credit activity yet"
          emptyDesc="Credit purchases and usage will show up here."
          rows={creditRows.map((r) => ({ id: r.id, date: r.created_at, type: r.type, description: r.description, amount: Number(r.amount), direction: r.direction }))}
        />
      ),
    },
  ];
  const shownTabs = view === "credits" ? creditTabs : tabs.filter((t) => t.key !== "credits");
  const creditsIn = creditRows.filter((r) => r.direction === "credit").reduce((n, r) => n + Number(r.amount), 0);
  const creditsUsed = creditRows.filter((r) => r.direction === "debit").reduce((n, r) => n + Number(r.amount), 0);

  if (view === "credits") {
    return (
      <div className="wl">
        <section className="wl-hero">
          <div className="wl-hero-main">
            <span className="db-eyebrow">My Credits</span>
            <div className="wl-balance">{credits.toLocaleString("en-US")} credits</div>
            <p>{isCreator ? "Credits reveal brands, apply to campaigns and unlock AI tools." : "Credits unlock creators, campaign invites and AI tools."}</p>
            {expiry.nextAmount > 0 && expiry.nextExpiresAt && (
              <p className="wl-hold">
                <Icon name="clock" size={13} /> {expiry.nextAmount} credits expire on {fmtDate(expiry.nextExpiresAt)}.
              </p>
            )}
          </div>
          <div className="wl-hero-tiles">
            <div className="wl-tile">
              <Icon name="trendUp" size={18} />
              <b>{creditsIn.toLocaleString("en-US")}</b>
              <span>Added</span>
            </div>
            <div className="wl-tile">
              <Icon name="ai" size={18} />
              <b>{creditsUsed.toLocaleString("en-US")}</b>
              <span>Used</span>
            </div>
            <div className="wl-tile">
              <Icon name="loyalty" size={18} />
              <b>{membershipActive ? profile.membership_plan || "Member" : "None"}</b>
              <span>{membershipActive ? `Until ${fmtDate(profile.membership_expires_at!)}` : "Subscription"}</span>
            </div>
          </div>
        </section>
        <div style={{ marginBottom: 18 }}>
          <CreditWalletCard buckets={buckets} creditsHref={isCreator ? "/creator/credits" : "/brand/credits"} plansHref={isCreator ? "/creator/membership" : "/brand/membership"} hasPlan={membershipActive} />
        </div>
        <WalletTabs tabs={shownTabs} />
      </div>
    );
  }

  return (
    <div className="wl">
      <section className="wl-hero">
        <div className="wl-hero-main">
          <span className="db-eyebrow">Wallet</span>
          <div className="wl-balance">{balance}</div>
          <p>{isCreator ? "Available to withdraw — payouts land here when a brand approves your content." : "Available to secure funds for your collaborations."}</p>
          {onHoldInr > 0 && (
            <p className="wl-hold">
              <Icon name="clock" size={13} /> {fmtCurrencyLocalized(onHoldInr, profile.country)} is on hold for your pending withdrawal — it is paid out when BrandGills approves it, and comes back here if it is declined.
            </p>
          )}
          <div className="wl-hero-actions">
            <Link href={isCreator ? "/creator/credits" : "/brand/credits"} className="db-btn ghost sm">
              <Icon name="ai" size={13} /> My Credits
            </Link>
            {isCreator && (
              <Link href="/creator/wallet/invoices" className="db-btn ghost sm">
                <Icon name="list" size={13} /> Invoices
              </Link>
            )}
          </div>
        </div>
        <div className="wl-hero-tiles">
          <div className="wl-tile">
            <Icon name="ai" size={18} />
            <b>{credits}</b>
            <span>
              {buckets.membership.toLocaleString("en-US")} membership · {buckets.topUp.toLocaleString("en-US")} top-up
            </span>
          </div>
          <div className="wl-tile">
            <Icon name="loyalty" size={18} />
            <b>{membershipActive ? profile.membership_plan || "Member" : "None"}</b>
            <span>{membershipActive ? `Until ${fmtDate(profile.membership_expires_at!)}` : profile.membership_plan ? "Expired" : "Membership"}</span>
          </div>
          <div className="wl-tile">
            <Icon name="trendUp" size={18} />
            <b>{rows.filter((r) => r.direction === "credit").length}</b>
            <span>Money in</span>
          </div>
        </div>
      </section>
      <WalletTabs tabs={shownTabs} />
    </div>
  );
}
