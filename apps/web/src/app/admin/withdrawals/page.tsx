import { requireRole } from "@/lib/auth/require-role";
import { createClient } from "@/lib/supabase/server";
import { getPublicProfilesByIds } from "@/lib/collaboration-data";
import { PageHeader } from "@/components/ui/PageHeader";
import { EmptyState } from "@/components/ui/EmptyState";
import { MetricCard } from "@/components/dashboard/MetricCard";
import { Icon } from "@/components/icons/Icon";
import { fmtAdmin as fmtCurrency, fmtDate } from "@/lib/format";
import { markWithdrawalPaid, rejectWithdrawal } from "./actions";
import { FilterBar } from "@/components/admin/AdminUi";
import { dateRange } from "@/lib/admin/data";
import { getLocationScope, intersectIds } from "@/lib/admin/location";
import { amountParam, matchProfileIds } from "@/lib/admin/filters";
import { ADMIN_CURRENCY_CODE } from "@/lib/format";
import type { WithdrawalRequest } from "@brandgills/shared";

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
    if (params.method && ["upi", "bank", "iban"].includes(params.method)) out = out.eq("payout_method", params.method);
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
  const pending = rows.filter((r) => r.status === "pending");
  const processed = rows.filter((r) => r.status !== "pending");

  return (
    <div>
      <PageHeader
        title="Withdrawal Requests"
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
                { value: "upi", label: "UPI" },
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

      <div className="alert-banner warning mb-16">
        <Icon name="info" size={15} />
        <span>
          No payout gateway (RazorpayX / Cashfree Payouts) is connected yet. Send the money from your bank or UPI app first, then mark the
          request paid with the bank/UPI reference. Rejecting a request returns the amount to the creator&apos;s wallet.
        </span>
      </div>

      {pending.length === 0 ? (
        <EmptyState icon="wallet" title="No pending withdrawals" desc="New requests from creators will show up here." />
      ) : (
        <div className="card mb-16">
          {pending.map((r) => {
            const name = profileById.get(r.creator_id)?.full_name || profileById.get(r.creator_id)?.username || "Creator";
            return (
              <div className="partner-row" key={r.id}>
                <div style={{ minWidth: 0 }}>
                  <div className="pr-name">
                    {name} <span className="pr-value" style={{ marginLeft: 8 }}>{fmtCurrency(r.amount)}</span>
                  </div>
                  <div className="text-xs text-muted mt-8">Requested {fmtDate(r.requested_at)}</div>
                  <div className="text-xs mt-8">
                    Platform fee <b>{fmtCurrency(Number(r.platform_fee ?? 0))}</b> · send <b>{fmtCurrency(Number(r.net_amount ?? r.amount))}</b>
                  </div>
                  <div className="text-xs mt-8">
                    {r.payout_method === "upi" ? (
                      <>UPI: <b>{r.payout_details.upi_id}</b></>
                    ) : r.payout_method === "iban" ? (
                      <>
                        IBAN: <b>{r.payout_details.holder_name}</b> · {r.payout_details.iban} · SWIFT {r.payout_details.swift} · {r.payout_details.bank_name}
                      </>
                    ) : (
                      <>
                        Bank: <b>{r.payout_details.holder_name}</b> · {r.payout_details.account} · IFSC {r.payout_details.ifsc}
                      </>
                    )}
                  </div>
                </div>
                <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                  <form action={markWithdrawalPaid.bind(null, r.id)} style={{ display: "flex", gap: 6 }}>
                    <input name="reference" type="text" placeholder="UTR / UPI ref" style={{ width: 130 }} />
                    <button type="submit" className="btn btn-gold btn-sm">
                      Mark Paid
                    </button>
                  </form>
                  <form action={rejectWithdrawal.bind(null, r.id)} style={{ display: "flex", gap: 6 }}>
                    <input name="admin_note" type="text" placeholder="Reason (optional)" style={{ width: 140 }} />
                    <button type="submit" className="btn btn-secondary btn-sm">
                      Reject
                    </button>
                  </form>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {processed.length > 0 && (
        <div className="card">
          <div className="card-header">
            <h3>History</h3>
          </div>
          {processed.map((r) => {
            const name = profileById.get(r.creator_id)?.full_name || profileById.get(r.creator_id)?.username || "Creator";
            return (
              <div className="partner-row" key={r.id}>
                <div style={{ minWidth: 0 }}>
                  <div className="pr-name">
                    {name} <span className="pr-value" style={{ marginLeft: 8 }}>{fmtCurrency(r.amount)}</span>
                    {Number(r.platform_fee) > 0 && <span className="text-xs text-muted" style={{ marginLeft: 8 }}>fee {fmtCurrency(Number(r.platform_fee))}</span>}
                  </div>
                  <div className="text-xs text-muted mt-8">
                    {r.processed_at ? fmtDate(r.processed_at) : fmtDate(r.requested_at)}
                    {r.admin_note ? ` · ${r.admin_note}` : ""}
                  </div>
                </div>
                <span className={`badge badge-${r.status === "paid" ? "success" : "danger"}`}>{r.status}</span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
