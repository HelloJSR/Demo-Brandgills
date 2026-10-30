"use client";

import { useActionState } from "react";
import { requestBankTopup, type BankTopupState } from "@/lib/actions/bank-topups";
import { BankDetails } from "@/components/billing/BankDetails";
import type { BankAccount } from "@/lib/bank-account";
import { StatusBadge } from "@/components/admin/AdminUi";
import { currencyForCountry } from "@/lib/currency";

export interface BankTopupRow {
  id: string;
  amountLabel: string;
  reference: string;
  status: "pending" | "approved" | "rejected";
  dateLabel: string;
  adminNote: string | null;
}

const STATUS: Record<BankTopupRow["status"], { label: string; tone: string }> = {
  pending: { label: "Being checked", tone: "warning" },
  approved: { label: "Added to wallet", tone: "success" },
  rejected: { label: "Not matched", tone: "danger" },
};

// Brand wallet → top up by bank transfer: BrandGills' account to pay into, a
// form to tell us about the transfer, and the brand's recent transfers.
export function BankTransferTopup({ account, country, recent }: { account: BankAccount; country: string | null; recent: BankTopupRow[] }) {
  const [state, formAction, pending] = useActionState<BankTopupState, FormData>(requestBankTopup, undefined);
  const currency = currencyForCountry(country);

  return (
    <div className="card mb-16">
      <div className="card-header">
        <h3>Top up by bank transfer</h3>
      </div>
      <p className="text-sm text-muted mb-16">
        Send the amount to BrandGills&apos; bank account from your business account, then tell us below. We add it to your wallet once the transfer reaches us — usually within one working day.
      </p>

      <BankDetails account={account} title="Pay to" note="Use your company name as the payment reference so we can match it quickly." />

      {state?.error && <div className="auth-error mb-8 mt-16">{state.error}</div>}
      {state?.success && (
        <div className="badge badge-success mb-8 mt-16" style={{ display: "flex" }}>
          {state.success}
        </div>
      )}

      <form action={formAction} className="mt-16">
        <div className="input-row">
          <div className="field">
            <label htmlFor="bt_amount">Amount you sent ({currency.code})</label>
            <input id="bt_amount" name="amount" type="number" min="0.01" step="0.01" required />
          </div>
          <div className="field">
            <label htmlFor="bt_ref">Transfer reference</label>
            <input id="bt_ref" name="reference" required maxLength={80} placeholder="UTR / transaction id from your bank" />
          </div>
        </div>
        <div className="field">
          <label htmlFor="bt_note">Note (optional)</label>
          <input id="bt_note" name="note" maxLength={300} placeholder="e.g. Sent from Emirates NBD, account ending 4521" />
        </div>
        <button type="submit" className="btn btn-gold btn-sm" disabled={pending}>
          {pending ? "Sending…" : "I've sent the transfer"}
        </button>
      </form>

      {recent.length > 0 && (
        <div className="bank-topup-list">
          <b>Your recent transfers</b>
          <ul>
            {recent.map((r) => (
              <li key={r.id}>
                <span>
                  <b>{r.amountLabel}</b>
                  <small>
                    {r.dateLabel} · ref {r.reference}
                    {r.status === "rejected" && r.adminNote ? ` · ${r.adminNote}` : ""}
                  </small>
                </span>
                <StatusBadge tone={STATUS[r.status].tone}>{STATUS[r.status].label}</StatusBadge>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
