import { requireRole } from "@/lib/auth/require-role";
import { createClient } from "@/lib/supabase/server";
import { getPublicProfilesByIds } from "@/lib/collaboration-data";
import { PageHeader } from "@/components/ui/PageHeader";
import { DataTable } from "@/components/ui/DataTable";
import { DateCell, MoneyCell, PersonCell } from "@/components/ui/cells";
import { MetricCard } from "@/components/dashboard/MetricCard";
import { Icon } from "@/components/icons/Icon";
import { fmtAdmin as fmtCurrency, fmtDate } from "@/lib/format";
import { markSalesPayoutPaid, markWithdrawalPaid, rejectSalesPayout, rejectWithdrawal } from "./actions";
import { createAdminClient } from "@/lib/supabase/admin";
import { FilterBar, StatusBadge } from "@/components/admin/AdminUi";
import { dateRange } from "@/lib/admin/data";
import { getLocationScope, intersectIds } from "@/lib/admin/location";
import { amountParam, matchProfileIds } from "@/lib/admin/filters";
import { ADMIN_CURRENCY_CODE } from "@/lib/format";
import type { WithdrawalRequest } from "@brandgills/shared";
import { getPlatformSettings } from "@/lib/platform-settings";
import { bankAccountOf } from "@/lib/bank-account";
import { BankDetails } from "@/components/billing/BankDetails";

type Search = { q?: string; status?: string; method?: string; min_amount?: string; from?: string; to?: string };

export default async function AdminWithdrawalsPage({ searchParams }: { searchParams: Promise<Search> }) {
  await requireRole("admin");
  const params = await searchParams;
  const supabase = await createClient();
  const { fromIso, toIso } = dateRange(params.from, params.to);
  const geo = await getLocationScope();
  const creatorIds = intersectIds(await matchProfileIds(params.q), geo.ids);
  /** Adds the creator's country to the select list when a location is picked in the top bar. */
  const sel = (cols: string) => (geo.country ? `${cols}, profiles!inner(country)` : cols);
  const minAmount = amountParam(params.min_amount);
  const filtered = <T extends { eq: (c: string, v: string) => T; in: (c: string, v: string[]) => T; gte: (c: string, v: string | number) => T; lte: (c: string, v: string) => T }>(q: T): T => {
    let out = q;
    if (params.status && ["pending", "paid", "rejected"].includes(params.status)) out = out.eq("status", params.status);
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
      .select(sel("id, creator_id, amount, payout_method, payout_details, status, admin_note, requested_at, processed_at, platform_fee, net_amount"))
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
        sub="Review each request. On approval the platform fee is deducted — send the creator the net amount, then mark it paid here."
      />

      <div className="table-wrap mb-16">
        <FilterBar
          basePath="/admin/withdrawals"
          values={params}
          search={{ placeholder: "Creator name, username or mobile" }}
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
        <BankDetails account={bankAccountOf(await getPlatformSettings())} title="Pay creators from" note="BrandGills' creator payout account. Change it in Settings → Billing & invoices." />
      </div>

      <div className="alert-banner warning mb-16">
        <Icon name="info" size={15} />
        <span>
          Withdrawals aren&apos;t paid out automatically. Send the money from your bank first, then mark the
          request paid with the bank reference. Rejecting a request returns the amount to the creator&apos;s wallet.
        </span>
      </div>

      <div className="table-wrap">
        <DataTable<WithdrawalRequest>
          rows={ordered}
          emptyTitle="No withdrawal requests"
          emptyDesc="New requests from creators will show up here."
          columns={[
            {
              label: "Creator",
              render: (r) => {
                const person = profileById.get(r.creator_id);
                return <PersonCell name={person?.full_name || person?.username || "Creator"} sub={person?.username ? `@${person.username.replace(/^@/, "")}` : undefined} href={`/admin/users/${r.creator_id}`} />;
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
              render: (r) => <StatusBadge tone={r.status === "paid" ? "success" : r.status === "rejected" ? "danger" : "warning"}>{r.status === "pending" ? "Pending" : r.status === "paid" ? "Paid" : "Rejected"}</StatusBadge>,
            },
            {
              label: "Action",
              render: (r) =>
                r.status === "pending" ? (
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
                  </span>
                ),
            },
          ]}
        />
      </div>

      {salesOrdered.length > 0 && (
        <div className="mt-16">
          <h3 style={{ margin: "0 0 10px", fontSize: 16 }}>Sales team payout requests</h3>
          <div className="table-wrap">
            <DataTable<SalesReq>
              rows={salesOrdered}
              emptyTitle="No sales payout requests"
              columns={[
                {
                  label: "Sales member",
                  render: (r) => {
                    const p = salesPeople.get(r.sales_id);
                    return <PersonCell name={p?.full_name || p?.username || "Sales member"} sub={p?.username ? `@${p.username.replace(/^@/, "")}` : undefined} href={`/admin/users/${r.sales_id}`} />;
                  },
                },
                { label: "Requested", render: (r) => <DateCell value={r.requested_at} />, nowrap: true },
                {
                  label: "Send money to",
                  render: (r) => (
                    <span className="cell-stack">
                      <b className="cell-primary">{r.payout_details.holder_name}</b>
                      {r.payout_method === "bank" && (
                        <span className="cell-sub">
                          {r.payout_details.account} · IFSC {r.payout_details.ifsc}
                        </span>
                      )}
                      {r.payout_method === "iban" && (
                        <span className="cell-sub">
                          {r.payout_details.iban} · SWIFT {r.payout_details.swift}
                        </span>
                      )}
                    </span>
                  ),
                },
                { label: "Amount", render: (r) => fmtCurrency(Number(r.amount)), align: "right" as const, nowrap: true },
                { label: "Fee", render: (r) => (Number(r.platform_fee) > 0 ? fmtCurrency(Number(r.platform_fee)) : "—"), align: "right" as const, nowrap: true },
                { label: "You send", render: (r) => <MoneyCell>{fmtCurrency(Number(r.net_amount))}</MoneyCell>, align: "right" as const, nowrap: true },
                {
                  label: "Status",
                  render: (r) => <StatusBadge tone={r.status === "paid" ? "success" : r.status === "rejected" ? "danger" : "warning"}>{r.status === "pending" ? "Pending" : r.status === "paid" ? "Paid" : "Rejected"}</StatusBadge>,
                },
                {
                  label: "Action",
                  render: (r) =>
                    r.status === "pending" ? (
                      <div className="wd-actions">
                        <form action={markSalesPayoutPaid.bind(null, r.id)}>
                          <input name="reference" type="text" placeholder="Bank reference (UTR)" aria-label="Bank payment reference (UTR)" />
                          <button type="submit" className="btn btn-gold btn-sm">
                            Mark Paid
                          </button>
                        </form>
                        <form action={rejectSalesPayout.bind(null, r.id)}>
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
                      </span>
                    ),
                },
              ]}
            />
          </div>
        </div>
      )}
    </div>
  );
}
