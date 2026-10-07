import Link from "next/link";
import { parsePlanLimits } from "@/lib/plan-limits";
import { Icon } from "@/components/icons/Icon";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { createClient } from "@/lib/supabase/server";
import { DataTable } from "@/components/ui/DataTable";
import { BuyCreditsForm } from "@/components/wallet/BuyCreditsForm";
import { FundEscrowForm } from "@/components/wallet/FundEscrowForm";
import { WithdrawSection } from "@/components/wallet/WithdrawSection";
import { WalletTabs, type WalletTab } from "@/components/wallet/WalletTabs";
import { daysUntil, fmtDate } from "@/lib/format";
import { fmtCurrencyLocalized } from "@/lib/currency";
import { MembershipPlans } from "@/components/wallet/MembershipPlans";
import { getCreditPackages, getPlatformSettings } from "@/lib/platform-settings";
import { accessRulesFor } from "@/lib/access";
import { razorpayConfigured, razorpayIsTest } from "@/lib/razorpay";
import { parsePlanAccess, planHighlights } from "@/lib/plan-access";
import { expireCredits } from "@/lib/credits";
import { accessCost, type CreditRateSheetItem, type MembershipPlan, type WithdrawalRequest } from "@brandgills/shared";

const WITHDRAWAL_STATUS_TONE: Record<WithdrawalRequest["status"], string> = {
  pending: "warning",
  paid: "success",
  rejected: "danger",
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

export async function WalletPage() {
  const profile = await getCurrentProfile();
  const supabase = await createClient();
  const isCreator = profile.account_type === "creator";
  const planAudiences = isCreator ? ["creator", "all"] : ["brand", "all"];
  // Razorpay connected? Then top-ups, credit packs and paid plans go through checkout.
  const razorpay = { enabled: razorpayConfigured(), test: razorpayIsTest() };
  // Write off expired credits first so the balance and history below are current.
  const expiry = await expireCredits(profile.id);
  const credits = Math.max(0, (profile.credits ?? 0) - expiry.expired);
  const [{ data: transactions }, { data: creditTx }, { data: withdrawals }, settings, packages, { data: plans }] = await Promise.all([
    supabase
      .from("wallet_transactions")
      .select("id, type, description, amount, direction, created_at")
      .eq("profile_id", profile.id)
      .order("created_at", { ascending: false })
      .limit(50),
    supabase
      .from("credit_transactions")
      .select("id, type, description, amount, direction, created_at")
      .eq("profile_id", profile.id)
      .order("created_at", { ascending: false })
      .limit(50),
    isCreator
      ? (async () => {
          // platform_fee / net_amount arrive with migration 0057; read without them until it has run.
          const full = await supabase
            .from("withdrawal_requests")
            .select("id, amount, payout_method, status, requested_at, processed_at, platform_fee, net_amount")
            .eq("creator_id", profile.id)
            .order("requested_at", { ascending: false })
            .limit(50);
          if (!full.error) return full;
          return supabase
            .from("withdrawal_requests")
            .select("id, amount, payout_method, status, requested_at, processed_at")
            .eq("creator_id", profile.id)
            .order("requested_at", { ascending: false })
            .limit(50);
        })()
      : Promise.resolve({ data: [] as WithdrawalRequest[] }),
    getPlatformSettings(),
    getCreditPackages(),
    supabase.from("membership_plans").select("*").eq("active", true).in("audience", planAudiences).order("sort_order"),
  ]);
  // Live rate sheet built from the admin's Access Control settings.
  const a = await accessRulesFor(profile.id);
  const chatRule = settings.access.chat_contact;
  const chatUnlock: CreditRateSheetItem[] =
    chatRule.locked && chatRule.allow_unlock !== false ? [{ label: "Share contact details in a chat", credits: accessCost(chatRule) }] : [];
  const rateSheet: CreditRateSheetItem[] = isCreator
    ? [
        { label: "Reveal the brand on a paid campaign", credits: accessCost(a.brand_identity_paid) },
        { label: "Reveal the brand on a barter campaign", credits: accessCost(a.brand_identity_barter) },
        { label: "Apply to a Campaign", credits: accessCost(a.campaign_apply) },
        ...chatUnlock,
      ]
    : [{ label: "Unlock a Creator (Discovery / Invite)", credits: accessCost(a.creator_profile) }, ...chatUnlock];
  const membershipDaysLeft = daysUntil(profile.membership_expires_at);
  const membershipActive = membershipDaysLeft !== null;

  const rows = (transactions ?? []) as WalletTxRow[];
  const creditRows = (creditTx ?? []) as CreditTxRow[];
  const withdrawalRows = (withdrawals ?? []) as WithdrawalRequest[];

  const balance = fmtCurrencyLocalized(profile.wallet_balance ?? 0, profile.country);
  const tabs: WalletTab[] = [
    ...(isCreator
      ? [
          {
            key: "withdraw",
            label: "Withdraw",
            icon: "wallet" as const,
            count: withdrawalRows.filter((r) => r.status === "pending").length,
            content: (
              <>
                <WithdrawSection profile={profile} fee={{ pct: settings.payouts.withdrawal_fee_pct, flatInr: settings.payouts.withdrawal_fee_flat_inr }} />
                {withdrawalRows.length > 0 && (
                  <div className="card mb-16">
                    <div className="card-header">
                      <h3>Withdrawal Requests</h3>
                    </div>
                    <DataTable
                      columns={[
                        { label: "Requested", render: (r: WithdrawalRequest) => fmtDate(r.requested_at) },
                        { label: "Method", render: (r) => (r.payout_method === "upi" ? "UPI" : r.payout_method === "iban" ? "International (IBAN)" : "Bank Account") },
                        { label: "Amount", render: (r) => fmtCurrencyLocalized(r.amount, profile.country) },
                        { label: "Platform fee", render: (r) => (Number(r.platform_fee) > 0 ? fmtCurrencyLocalized(Number(r.platform_fee), profile.country) : "—") },
                        { label: "You receive", render: (r) => fmtCurrencyLocalized(Number(r.net_amount ?? r.amount), profile.country) },
                        {
                          label: "Status",
                          render: (r) => <span className={`badge badge-${WITHDRAWAL_STATUS_TONE[r.status]}`}>{r.status}</span>,
                        },
                      ]}
                      rows={withdrawalRows}
                    />
                  </div>
                )}
              </>
            ),
          },
        ]
      : [{ key: "escrow", label: "Top up & secured funds", icon: "wallet" as const, content: <FundEscrowForm country={profile.country} razorpay={razorpay} /> }]),
    { key: "credits", label: "Buy credits", icon: "ai", content: <BuyCreditsForm razorpay={razorpay} country={profile.country} packages={packages} rateSheet={rateSheet} unlockCost={accessCost(settings.access.creator_profile)} /> },
    {
      key: "membership",
      label: "Membership",
      icon: "loyalty",
      content: (
        <MembershipPlans
          razorpay={razorpay}
          highlights={Object.fromEntries(((plans ?? []) as MembershipPlan[]).map((p) => [p.id, planHighlights(parsePlanAccess(p.access), settings, parsePlanLimits(p.access))]))}
          plans={(plans ?? []) as MembershipPlan[]}
          country={profile.country}
          currentPlan={membershipActive ? profile.membership_plan : null}
          daysLeft={membershipDaysLeft}
        />
      ),
    },
    {
      key: "history",
      label: "History",
      icon: "list",
      content: (
        <div className="wl-history">
          <div className="card">
            <div className="card-header">
              <h3>Wallet Transactions</h3>
            </div>
            <DataTable
              columns={[
                { label: "Date", render: (r: WalletTxRow) => fmtDate(r.created_at) },
                { label: "Type", render: (r) => r.type },
                { label: "Description", render: (r) => r.description },
                {
                  label: "Amount",
                  render: (r) => (
                    <span style={{ color: r.direction === "credit" ? "var(--color-success)" : "var(--color-danger)" }}>
                      {r.direction === "credit" ? "+" : "-"}
                      {fmtCurrencyLocalized(r.amount, profile.country)}
                    </span>
                  ),
                },
              ]}
              rows={rows}
              emptyTitle="No transactions yet"
              emptyDesc="Wallet top-ups, secured holds and collaboration payouts will show up here."
            />
          </div>
          <div className="card">
            <div className="card-header">
              <h3>Credit History</h3>
            </div>
            <DataTable
              columns={[
                { label: "Date", render: (r: CreditTxRow) => fmtDate(r.created_at) },
                { label: "Type", render: (r) => r.type.replace(/_/g, " ") },
                { label: "Description", render: (r) => r.description },
                {
                  label: "Credits",
                  render: (r) => (
                    <span style={{ color: r.direction === "credit" ? "var(--color-success)" : "var(--color-danger)" }}>
                      {r.direction === "credit" ? "+" : "-"}
                      {r.amount}
                    </span>
                  ),
                },
              ]}
              rows={creditRows}
              emptyTitle="No credit activity yet"
              emptyDesc="Credit purchases and usage will show up here."
            />
          </div>
        </div>
      ),
    },
  ];

  return (
    <div className="wl">
      <section className="wl-hero">
        <div className="wl-hero-main">
          <span className="db-eyebrow">Wallet</span>
          <div className="wl-balance">{balance}</div>
          <p>{isCreator ? "Available to withdraw — payouts land here when a brand approves your content." : "Available to secure funds for your collaborations."}</p>
          <div className="wl-hero-actions">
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
            <span>{expiry.nextAmount > 0 && expiry.nextExpiresAt ? `${expiry.nextAmount} expire ${fmtDate(expiry.nextExpiresAt)}` : "Credits"}</span>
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
      <WalletTabs tabs={tabs} />
    </div>
  );
}
