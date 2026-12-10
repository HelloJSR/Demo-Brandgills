import Link from "next/link";
import { ExportCsvButton } from "@/components/ui/ExportCsvButton";
import { requireRole } from "@/lib/auth/require-role";
import { createClient } from "@/lib/supabase/server";
import { getPublicProfilesByIds } from "@/lib/collaboration-data";
import { PageHeader } from "@/components/ui/PageHeader";
import { DataTable } from "@/components/ui/DataTable";
import { DateCell, MoneyCell, PersonCell } from "@/components/ui/cells";
import { MetricCard } from "@/components/dashboard/MetricCard";
import { Icon } from "@/components/icons/Icon";
import { fmtDate } from "@/lib/format";
import { markSalesPayoutPaid, markWithdrawalFailed, markWithdrawalPaid, rejectSalesPayout, rejectWithdrawal } from "./actions";
import { createAdminClient } from "@/lib/supabase/admin";
import { FilterBar, StatusBadge } from "@/components/admin/AdminUi";
import { dateRange } from "@/lib/admin/data";
import { getLocationScope, intersectIds } from "@/lib/admin/location";
import { amountParam, matchProfileIds } from "@/lib/admin/filters";
import { businessTypeOf, type WithdrawalRequest } from "@brandgills/shared";
import { getPlatformSettings } from "@/lib/platform-settings";
import { bankAccountOf } from "@/lib/bank-account";
import { BankDetails } from "@/components/billing/BankDetails";
import { getAdminMoney } from "@/lib/admin/money";

type Search = { q?: string; status?: string; method?: string; min_amount?: string; from?: string; to?: string };

export default async function AdminWithdrawalsPage({ searchParams }: { searchParams: Promise<Search> }) {
  const { fmtAdmin: fmtCurrency, ADMIN_CURRENCY_CODE, fromAdmin } = await getAdminMoney();
  await requireRole("admin");
  const params = await searchParams;
  const supabase = await createClient();
  const { fromIso, toIso } = dateRange(params.from, params.to);
  const geo = await getLocationScope();
  const creatorIds = intersectIds(await matchProfileIds(params.q), geo.ids);
  /** Adds the creator's country to the select list when a location is picked in the top bar. */
  const sel = (cols: string) => (geo.country ? `${cols}, profiles!withdrawal_requests_creator_id_fkey!inner(country)` : cols);
  const minAmount = amountParam(params.min_amount, fromAdmin);
  const filtered = <T extends { eq: (c: string, v: string) => T; in: (c: string, v: string[]) => T; gte: (c: string, v: string | number) => T; lte: (c: string, v: string) => T }>(q: T): T => {
    let out = q;
    if (params.status && ["pending", "paid", "rejected", "failed"].includes(params.status)) out = out.eq("status", params.status);
    if (params.method && ["bank", "iban"].includes(params.method)) out = out.eq("payout_method", params.method);
    if (creatorIds) out = out.in("creator_id", creatorIds);
    if (geo.country) out = out.eq("profiles.country", geo.country);
    if (minAmount != null) out = out.gte("amount", minAmount);
    if (fromIso) out = out.gte("requested_at", fromIso);
    if (toIso) out = out.lte("requested_at", toIso);
    return out;
  };

  // platform_fee / net_amount arrive with migration 0057; read without them until it has run.
  const full = await filtered(
    supabase
      .from("withdrawal_requests")
      .select(sel("id, creator_id, amount, payout_method, payout_details, status, admin_note, requested_at, processed_at, platform_fee, net_amount, wallet_transaction_id"))
      .order("requested_at", { ascending: false })
      .limit(100),
  );
  const { data: requests } = full.error
    ? await filtered(
        supabase
          .from("withdrawal_requests")
          .select(sel("id, creator_id, amount, payout_method, payout_details, status, admin_note, requested_at, processed_at"))
          .order("requested_at", { ascending: false })
          .limit(100),
      )
    : full;

  const rows = (requests ?? []) as unknown as WithdrawalRequest[];
  const profileById = await getPublicProfilesByIds(rows.map((r) => r.creator_id));
  // Creators withdraw earnings; brands and agencies take unused wallet money back (migration 0116).
  const ownerIds = Array.from(new Set(rows.map((r) => r.creator_id)));
  const { data: ownerRows } = ownerIds.length ? await createAdminClient().from("profiles").select("id, account_type, metadata").in("id", ownerIds) : { data: [] };
  const accountLabel = new Map(((ownerRows ?? []) as { id: string; account_type: string; metadata: Record<string, unknown> | null }[]).map((p) => [p.id, p.account_type === "creator" ? "Creator" : p.account_type === "agency" || businessTypeOf(p.metadata) === "agency" ? "Agency" : "Brand"]));
  const nameOf = (id: string) => {
    const p = profileById.get(id);
    return (accountLabel.get(id) === "Creator" ? p?.full_name || p?.business_name : p?.business_name || p?.full_name) || p?.username || accountLabel.get(id) || "User";
  };

  // Sales team payout requests (migration 0070) — shown in their own table below.
  type SalesReq = { id: string; sales_id: string; amount: number; platform_fee: number; net_amount: number; payout_method: string | null; payout_details: Record<string, string>; status: string; admin_note: string | null; requested_at: string; processed_at: string | null };
  const salesResult = await createAdminClient().from("sales_payout_requests").select("*").order("requested_at", { ascending: false }).limit(100);
  const salesReqs = (salesResult.error ? [] : (salesResult.data ?? [])) as unknown as SalesReq[];
  const salesPeople = salesReqs.length ? await getPublicProfilesByIds(salesReqs.map((r) => r.sales_id)) : new Map();
  const salesOrdered = [...salesReqs.filter((r) => r.status === "pending"), ...salesReqs.filter((r) => r.status !== "pending")];
  const pending = rows.filter((r) => r.status === "pending");
  const processed = rows.filter((r) => r.status !== "pending");
  // Pending requests first (they need an action), then what was already handled.
  const ordered = [...pending, ...processed];

  return (
    <div>
      <PageHeader
        title="Payout Requests"
        sub="Review each request from creators and brands. Send the amount in the You send column, then mark it paid here."
        actions={
          <Link href="/admin/pricing/payouts" className="btn btn-secondary btn-sm">
            <Icon name="settings" size={14} /> Payout rules
          </Link>
        }
      />

      <div className="table-wrap mb-16">
        <FilterBar
          basePath="/admin/withdrawals"
          values={params}
          search={{ placeholder: "Name, username or mobile" }}
          dates
          texts={[{ name: "min_amount", placeholder: `Min amount (${ADMIN_CURRENCY_CODE})`, type: "number" }]}
          selects={[
            {
              name: "status",
              label: "Status",
              options: [
                { value: "pending", label: "Pending" },
                { value: "paid", label: "Paid" },
                { value: "rejected", label: "Rejected" },
                { value: "failed", label: "Failed" },
              ],
            },
            {
              name: "method",
              label: "Method",
              options: [
                { value: "bank", label: "Bank (India)" },
                { value: "iban", label: "International (IBAN)" },
              ],
            },
          ]}
          right={<ExportCsvButton filename="brandgills-payout-requests.csv" headers={["Requested", "Account", "Type", "Method", `Amount (${ADMIN_CURRENCY_CODE})`, "Status", "Processed"]} rows={rows.map((r) => [r.requested_at.slice(0, 10), nameOf(r.creator_id), accountLabel.get(r.creator_id) ?? "", r.payout_method ?? "", Number(r.amount), r.status, r.processed_at ? r.processed_at.slice(0, 10) : ""])} />}
        />
      </div>

      <div className="grid grid-3 mb-16">
        <MetricCard label="Pending Requests" value={pending.length} icon="clock" />
        <MetricCard label="Pending Amount" value={fmtCurrency(pending.reduce((s, r) => s + Number(r.amount), 0))} icon="wallet" note={`${fmtCurrency(pending.reduce((s, r) => s + Number(r.net_amount ?? r.amount), 0))} to send after fees`} />
        <MetricCard
          label="Paid (last 100)"
          value={fmtCurrency(processed.filter((r) => r.status === "paid").reduce((s, r) => s + Number(r.amount), 0))}
          icon="checkCircle"
        />
      </div>

      <div className="card mb-16">
        <BankDetails account={bankAccountOf(await getPlatformSettings())} title="Pay from" note="BrandGills' payout account. Change it in Settings → Billing & invoices." />
      </div>

      <div className="alert-banner warning mb-16">
        <Icon name="info" size={15} />
        <span>
          Withdrawals aren&apos;t paid out automatically. Send the money from your bank first, then mark the
          request paid with the bank reference. Rejecting a request returns the amount to their wallet, and so does
          marking a paid request Failed (when the bank sends the transfer back). Each request can only be settled once.
        </span>
      </div>

      <div className="table-wrap">
        <DataTable<WithdrawalRequest>
          rows={ordered}
          emptyTitle="No withdrawal requests"
          emptyDesc="New requests from creators and brands will show up here."
          columns={[
            {
              label: "Account",
              render: (r) => {
                const person = profileById.get(r.creator_id);
                return <PersonCell name={nameOf(r.creator_id)} sub={[accountLabel.get(r.creator_id), person?.username ? `@${person.username.replace(/^@/, "")}` : null].filter(Boolean).join(" · ") || undefined} href={`/admin/users/${r.creator_id}`} />;
              },
            },
            { label: "Requested", render: (r) => <DateCell value={r.requested_at} />, nowrap: true },
            {
              label: "Method",
              render: (r) => <StatusBadge tone="info">{r.payout_method === "iban" ? "IBAN" : "Bank"}</StatusBadge>,
            },
            {
              label: "Send money to",
              render: (r) => (
                <span className="cell-stack">
                  {r.payout_method === "iban" ? (
                    <>
                      <b className="cell-primary">{r.payout_details.holder_name}</b>
                      <span className="cell-sub">
                        {r.payout_details.iban} · SWIFT {r.payout_details.swift}
                      </span>
                      <span className="cell-sub">{r.payout_details.bank_name}</span>
                    </>
                  ) : (
                    <>
                      <b className="cell-primary">{r.payout_details.holder_name}</b>
                      <span className="cell-sub">
                        {r.payout_details.account} · IFSC {r.payout_details.ifsc}
                      </span>
                    </>
                  )}
                </span>
              ),
            },
            { label: "Amount", render: (r) => fmtCurrency(Number(r.amount)), align: "right" as const, nowrap: true },
            { label: "Fee", render: (r) => (Number(r.platform_fee ?? 0) > 0 ? fmtCurrency(Number(r.platform_fee)) : "—"), align: "right" as const, nowrap: true },
            {
              label: "You send",
              render: (r) => <MoneyCell>{fmtCurrency(Number(r.net_amount ?? r.amount))}</MoneyCell>,
              align: "right" as const,
              nowrap: true,
            },
            {
              label: "Status",
              render: (r) => <StatusBadge tone={r.status === "paid" ? "success" : r.status === "rejected" || r.status === "failed" ? "danger" : "warning"}>{r.status === "pending" ? "Pending" : r.status === "paid" ? "Paid" : r.status === "failed" ? "Failed" : "Rejected"}</StatusBadge>,
            },
            {
              label: "Action",
              render: (r) =>
                r.status === "pending" && !r.wallet_transaction_id ? (
                  <div className="wd-actions">
                    <StatusBadge tone="danger">No wallet hold — reject only</StatusBadge>
                    <form action={rejectWithdrawal.bind(null, r.id)}>
                      <input name="admin_note" type="text" placeholder="Reason (optional)" aria-label="Reason for rejecting" />
                      <button type="submit" className="btn btn-secondary btn-sm">
                        Reject
                      </button>
                    </form>
                  </div>
                ) : r.status === "pending" ? (
                  <div className="wd-actions">
                    <form action={markWithdrawalPaid.bind(null, r.id)}>
                      <input name="reference" type="text" placeholder="Bank reference (UTR)" aria-label="Bank payment reference (UTR)" />
                      <button type="submit" className="btn btn-gold btn-sm">
                        Mark Paid
                      </button>
                    </form>
                    <form action={rejectWithdrawal.bind(null, r.id)}>
                      <input name="admin_note" type="text" placeholder="Reason (optional)" aria-label="Reason for rejecting" />
                      <button type="submit" className="btn btn-secondary btn-sm">
                        Reject
                      </button>
                    </form>
                  </div>
                ) : (
                  <span className="cell-stack">
                    <span className="cell-primary cell-plain">{r.processed_at ? fmtDate(r.processed_at) : fmtDate(r.requested_at)}</span>
                    {r.admin_note && <span className="cell-sub">{r.admin_note}</span>}
                    {r.status === "paid" && (
                      <div className="wd-actions">
                        <form action={markWithdrawalFailed.bind(null, r.id)}>
                          <input name="admin_note" type="text" placeholder="Reason (optional)" aria-label="Reason the payout failed" />
                          <button type="submit" className="btn btn-secondary btn-sm">
                            Mark Failed
                          </button>
                        </form>
                      </div>
                    )}
                  </span>
                ),
            },
          ]}
        />
      </div>

      {salesOrdered.length > 0 && (
        <div className="alert-banner mt-16">
          <span>
            {salesOrdered.filter((r) => r.status === "pending").length} sales team payout request(s) waiting.{" "}
            <Link className="link" href="/admin/sales/payouts">
              Open Sales Payouts
            </Link>
          </span>
        </div>
      )}
    </div>
  );
}
