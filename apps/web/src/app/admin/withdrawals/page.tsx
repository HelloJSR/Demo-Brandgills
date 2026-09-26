import { requireRole } from "@/lib/auth/require-role";
import { createClient } from "@/lib/supabase/server";
import { getPublicProfilesByIds } from "@/lib/collaboration-data";
import { PageHeader } from "@/components/ui/PageHeader";
import { EmptyState } from "@/components/ui/EmptyState";
import { MetricCard } from "@/components/dashboard/MetricCard";
import { Icon } from "@/components/icons/Icon";
import { fmtAdmin as fmtCurrency, fmtDate } from "@/lib/format";
import { markWithdrawalPaid, rejectWithdrawal } from "./actions";
import type { WithdrawalRequest } from "@brandgills/shared";

export default async function AdminWithdrawalsPage() {
  await requireRole("admin");
  const supabase = await createClient();

  const { data: requests } = await supabase
    .from("withdrawal_requests")
    .select("id, creator_id, amount, payout_method, payout_details, status, admin_note, requested_at, processed_at")
    .order("requested_at", { ascending: false })
    .limit(100);

  const rows = (requests ?? []) as WithdrawalRequest[];
  const profileById = await getPublicProfilesByIds(rows.map((r) => r.creator_id));
  const pending = rows.filter((r) => r.status === "pending");
  const processed = rows.filter((r) => r.status !== "pending");

  return (
    <div>
      <PageHeader
        title="Withdrawal Requests"
        sub="No payout API is connected yet — send the money manually via your own banking/UPI app, then mark the request paid here."
      />

      <div className="grid grid-3 mb-16">
        <MetricCard label="Pending Requests" value={pending.length} icon="clock" />
        <MetricCard label="Pending Amount" value={fmtCurrency(pending.reduce((s, r) => s + Number(r.amount), 0))} icon="wallet" />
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
