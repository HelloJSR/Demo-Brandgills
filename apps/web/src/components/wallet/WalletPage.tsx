import Link from "next/link";
import { Icon } from "@/components/icons/Icon";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/ui/PageHeader";
import { MetricCard } from "@/components/dashboard/MetricCard";
import { DataTable } from "@/components/ui/DataTable";
import { BuyCreditsForm } from "@/components/wallet/BuyCreditsForm";
import { FundEscrowForm } from "@/components/wallet/FundEscrowForm";
import { WithdrawSection } from "@/components/wallet/WithdrawSection";
import { daysUntil, fmtDate } from "@/lib/format";
import { fmtCurrencyLocalized } from "@/lib/currency";
import { MembershipPlans } from "@/components/wallet/MembershipPlans";
import { getCreditPackages, getPlatformSettings } from "@/lib/platform-settings";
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
      ? supabase
          .from("withdrawal_requests")
          .select("id, amount, payout_method, status, requested_at, processed_at")
          .eq("creator_id", profile.id)
          .order("requested_at", { ascending: false })
          .limit(50)
      : Promise.resolve({ data: [] as WithdrawalRequest[] }),
    getPlatformSettings(),
    getCreditPackages(),
    supabase.from("membership_plans").select("*").eq("active", true).in("audience", planAudiences).order("sort_order"),
  ]);
  // Live rate sheet built from the admin's Access Control settings.
  const a = settings.access;
  const chatUnlock: CreditRateSheetItem[] =
    a.chat_contact.locked && a.chat_contact.allow_unlock !== false ? [{ label: "Share contact details in a chat", credits: accessCost(a.chat_contact) }] : [];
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

  return (
    <div>
      <PageHeader
        title="Wallet, Credits & Membership"
        sub="Your balance, credits and transaction history."
        actions={
          isCreator ? (
            <Link href="/creator/wallet/invoices" className="btn btn-secondary btn-sm">
              <Icon name="list" size={13} /> Invoices
            </Link>
          ) : undefined
        }
      />

      <div className="grid grid-3 mb-16">
        <MetricCard label="Wallet Balance" value={fmtCurrencyLocalized(profile.wallet_balance ?? 0, profile.country)} icon="wallet" />
        <MetricCard label="Available Credits" value={profile.credits ?? 0} icon="ai" />
        <MetricCard
          label="Membership"
          value={membershipActive ? profile.membership_plan || "None" : "None"}
          icon="loyalty"
          note={membershipActive ? `Valid until ${fmtDate(profile.membership_expires_at!)}` : profile.membership_plan ? "Expired" : undefined}
        />
      </div>

      {!isCreator && (
        <div className="mb-16">
          <FundEscrowForm country={profile.country} />
        </div>
      )}

      <div className="mb-16">
        <BuyCreditsForm country={profile.country} packages={packages} rateSheet={rateSheet} unlockCost={accessCost(settings.access.creator_profile)} />
      </div>

      <div className="mb-16">
        <MembershipPlans
          plans={(plans ?? []) as MembershipPlan[]}
          country={profile.country}
          currentPlan={membershipActive ? profile.membership_plan : null}
          daysLeft={membershipDaysLeft}
        />
      </div>

      {isCreator && (
        <>
          <WithdrawSection profile={profile} />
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
      )}

      <div className="card mb-16">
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
          emptyDesc="Wallet top-ups, escrow holds and collaboration payouts will show up here."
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
  );
}
