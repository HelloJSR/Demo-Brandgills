import { getCurrentProfile } from "@/lib/auth/require-role";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/ui/PageHeader";
import { MetricCard } from "@/components/dashboard/MetricCard";
import { DataTable } from "@/components/ui/DataTable";
import { fmtCurrency, fmtDate } from "@/lib/format";

interface WalletTxRow {
  id: string;
  type: string;
  description: string;
  amount: number;
  direction: "credit" | "debit";
  created_at: string;
}

export default async function CreatorWalletPage() {
  const profile = await getCurrentProfile();
  const supabase = await createClient();
  const { data: transactions } = await supabase
    .from("wallet_transactions")
    .select("id, type, description, amount, direction, created_at")
    .eq("profile_id", profile.id)
    .order("created_at", { ascending: false })
    .limit(50);

  const rows = (transactions ?? []) as WalletTxRow[];

  return (
    <div>
      <PageHeader title="Wallet, Credits & Membership" sub="Your balance, credits and transaction history." />

      <div className="grid grid-3 mb-16">
        <MetricCard label="Wallet Balance" value={fmtCurrency(profile.wallet_balance ?? 0)} icon="wallet" />
        <MetricCard label="Available Credits" value={profile.credits ?? 0} icon="ai" />
        <MetricCard label="Membership" value={profile.membership_plan || "None"} icon="loyalty" />
      </div>

      <div className="card">
        <div className="card-header">
          <h3>Transaction History</h3>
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
                  {fmtCurrency(r.amount)}
                </span>
              ),
            },
          ]}
          rows={rows}
          emptyTitle="No transactions yet"
          emptyDesc="Wallet top-ups, credit purchases and campaign earnings will show up here."
        />
      </div>
    </div>
  );
}
