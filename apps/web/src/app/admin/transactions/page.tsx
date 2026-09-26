import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/ui/PageHeader";
import { DataTable } from "@/components/ui/DataTable";
import { MetricCard } from "@/components/dashboard/MetricCard";
import { ExportCsvButton } from "@/components/ui/ExportCsvButton";
import { FilterBar, Pagination } from "@/components/admin/AdminUi";
import { PAGE_SIZE, dateRange, displayName, getProfilesMap, humanize, pageFrom } from "@/lib/admin/data";
import { fmtDateTime, fmtAdmin, toAdmin, ADMIN_CURRENCY_CODE } from "@/lib/format";

type Search = { ledger?: string; type?: string; direction?: string; from?: string; to?: string; page?: string };

interface TxRow {
  id: string;
  profile_id: string;
  type: string;
  description: string;
  amount: number;
  direction: "credit" | "debit";
  created_at: string;
  collaboration_id?: string | null;
  platform_fee?: number | null;
  price_inr?: number | null;
}

const WALLET_TYPES = [
  "escrow_deposit",
  "escrow_hold",
  "escrow_refund",
  "collaboration_payout",
  "withdrawal",
  "withdrawal_reversal",
  "refund",
  "admin_credit",
  "admin_debit",
];
const CREDIT_TYPES = ["credit_purchase", "membership_credits", "unlock_creator", "admin_grant", "admin_deduction", "credit_expiry"];

// Financial monitoring (§4.11/§4.18: "Monitor wallet transactions, payments,
// refunds, commissions, payouts … and overall platform revenue").
export default async function AdminTransactionsPage({ searchParams }: { searchParams: Promise<Search> }) {
  const params = await searchParams;
  const ledger = params.ledger === "credits" ? "credits" : "wallet";
  const page = pageFrom(params.page);
  const { fromIso, toIso } = dateRange(params.from, params.to);
  const supabase = await createClient();

  const table = ledger === "wallet" ? "wallet_transactions" : "credit_transactions";
  const columns =
    ledger === "wallet"
      ? "id, profile_id, type, description, amount, direction, created_at, collaboration_id, platform_fee"
      : "id, profile_id, type, description, amount, direction, created_at, price_inr";
  let query = supabase
    .from(table)
    .select(columns, { count: "exact" })
    .order("created_at", { ascending: false })
    .range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);
  if (params.type && /^[a-z_]+$/.test(params.type)) query = query.eq("type", params.type);
  if (params.direction === "credit" || params.direction === "debit") query = query.eq("direction", params.direction);
  if (fromIso) query = query.gte("created_at", fromIso);
  if (toIso) query = query.lte("created_at", toIso);

  // Revenue summary honours the same date range.
  const within = <T extends { gte: (c: string, v: string) => T; lte: (c: string, v: string) => T }>(q: T): T => {
    let out = q;
    if (fromIso) out = out.gte("created_at", fromIso);
    if (toIso) out = out.lte("created_at", toIso);
    return out;
  };
  const [{ data, count }, { data: payouts }, { data: creditSales }, { data: memberships }, { data: refunds }] = await Promise.all([
    query,
    within(supabase.from("wallet_transactions").select("amount, platform_fee").eq("type", "collaboration_payout")).limit(10000),
    within(supabase.from("credit_transactions").select("price_inr").eq("type", "credit_purchase")).limit(10000),
    within(supabase.from("membership_subscriptions").select("price_inr")).limit(10000),
    within(supabase.from("wallet_transactions").select("amount").in("type", ["refund", "escrow_refund"])).limit(10000),
  ]);

  const rows = (data ?? []) as unknown as TxRow[];
  const people = await getProfilesMap(rows.map((r) => r.profile_id));
  const total = (list: unknown[] | null, key: string) => ((list ?? []) as Record<string, number | null>[]).reduce((s, r) => s + Number(r[key] ?? 0), 0);
  const commission = total(payouts, "platform_fee");
  const creditRevenue = total(creditSales, "price_inr");
  const membershipRevenue = total(memberships, "price_inr");
  const baseParams = { ledger, from: params.from, to: params.to };

  return (
    <div>
      <PageHeader title="Transactions & Revenue" />

      <div className="grid grid-4 mb-16">
        <MetricCard label="Platform Revenue" value={fmtAdmin(commission + creditRevenue + membershipRevenue)} icon="dirham" note="Commission + credits + memberships" />
        <MetricCard label="Commission" value={fmtAdmin(commission)} icon="target" note={`On ${fmtAdmin(total(payouts, "amount"))} paid out`} />
        <MetricCard label="Credit & Membership Sales" value={fmtAdmin(creditRevenue + membershipRevenue)} icon="loyalty" note={`${(creditSales ?? []).length} credit top-ups`} />
        <MetricCard label="Refunds Issued" value={fmtAdmin(total(refunds, "amount"))} icon="refresh" />
      </div>

      <div className="tabs">
        <Link href={`/admin/transactions?${new URLSearchParams({ ...stripEmpty(baseParams), ledger: "wallet" })}`} className={`tab-item${ledger === "wallet" ? " active" : ""}`}>
          Wallet ledger (money)
        </Link>
        <Link href={`/admin/transactions?${new URLSearchParams({ ...stripEmpty(baseParams), ledger: "credits" })}`} className={`tab-item${ledger === "credits" ? " active" : ""}`}>
          Credit ledger
        </Link>
      </div>

      <div className="table-wrap">
        <FilterBar
          basePath="/admin/transactions"
          values={params}
          hidden={{ ledger }}
          dates
          selects={[
            { name: "type", label: "Type", options: (ledger === "wallet" ? WALLET_TYPES : CREDIT_TYPES).map((t) => ({ value: t, label: humanize(t) })) },
            {
              name: "direction",
              label: "Direction",
              options: [
                { value: "credit", label: "Money in (credit)" },
                { value: "debit", label: "Money out (debit)" },
              ],
            },
          ]}
          right={
            <ExportCsvButton
              filename={`brandgills-${ledger}-ledger.csv`}
              headers={["Date", "Account", "Type", "Description", "Direction", ledger === "wallet" ? `Amount (${ADMIN_CURRENCY_CODE})` : "Credits", `${ledger === "wallet" ? "Platform fee" : "Price"} (${ADMIN_CURRENCY_CODE})`]}
              rows={rows.map((r) => [
                fmtDateTime(r.created_at),
                displayName(people.get(r.profile_id)),
                humanize(r.type),
                r.description,
                r.direction,
                ledger === "wallet" ? toAdmin(r.amount) : Number(r.amount),
                toAdmin(ledger === "wallet" ? r.platform_fee : r.price_inr),
              ])}
            />
          }
        />
        <DataTable<TxRow>
          rows={rows}
          emptyTitle="No transactions found"
          columns={[
            { label: "Date", render: (r) => fmtDateTime(r.created_at) },
            {
              label: "Account",
              render: (r) => (
                <Link className="link" href={`/admin/users/${r.profile_id}`}>
                  {displayName(people.get(r.profile_id))}
                </Link>
              ),
            },
            { label: "Type", render: (r) => humanize(r.type) },
            {
              label: "Description",
              render: (r) =>
                r.collaboration_id ? (
                  <Link className="link" href={`/admin/collaborations/${r.collaboration_id}`}>
                    {r.description}
                  </Link>
                ) : (
                  r.description
                ),
            },
            {
              label: ledger === "wallet" ? "Amount" : "Credits",
              render: (r) => (
                <span className={r.direction === "credit" ? "admin-amount-in" : "admin-amount-out"}>
                  {r.direction === "credit" ? "+" : "−"}
                  {ledger === "wallet" ? fmtAdmin(Number(r.amount)) : r.amount}
                </span>
              ),
            },
            ledger === "wallet"
              ? { label: "Fee", render: (r: TxRow) => (r.platform_fee != null ? fmtAdmin(Number(r.platform_fee)) : "—") }
              : { label: "Price", render: (r: TxRow) => (r.price_inr != null ? fmtAdmin(Number(r.price_inr)) : "—") },
          ]}
        />
        <Pagination basePath="/admin/transactions" values={{ ...params, ledger }} page={page} pageSize={PAGE_SIZE} total={count ?? 0} />
      </div>
    </div>
  );
}

function stripEmpty(obj: Record<string, string | undefined>): Record<string, string> {
  return Object.fromEntries(Object.entries(obj).filter((e): e is [string, string] => !!e[1]));
}
