"use client";

import { useActionState, useState } from "react";
import { savePayoutDetails, requestWithdrawal, type ActionState } from "@/lib/actions/wallet";
import type { Profile } from "@brandgills/shared";
import { currencyForCountry, fmtCurrencyLocalized, inrToLocal, localToInr } from "@/lib/currency";
import { formatIban, maskIban } from "@/lib/iban";

type Method = "bank" | "iban";

export function WithdrawSection({
  profile,
  fee,
  minInr = 0,
  hasPending = false,
}: {
  profile: Profile;
  /** Platform fee rule for withdrawals (INR for the flat part). */
  fee?: { pct: number; flatInr: number };
  /** Smallest withdrawal allowed (Admin → Pricing → Payouts), in INR. */
  minInr?: number;
  /** A request is already waiting for approval: only one at a time. */
  hasPending?: boolean;
}) {
  const [payoutState, payoutAction, payoutPending] = useActionState<ActionState, FormData>(savePayoutDetails, undefined);
  const [withdrawState, withdrawAction, withdrawPending] = useActionState<ActionState, FormData>(requestWithdrawal, undefined);
  // Bank details only: an Indian bank account (account number + IFSC) for India, an IBAN for everyone else.
  const inIndia = (profile.country ?? "IN") === "IN";
  const saved = profile.payout_method === "bank" || profile.payout_method === "iban" ? profile.payout_method : null;
  const [method] = useState<Method>(saved ?? (inIndia ? "bank" : "iban"));
  const [editingPayout, setEditingPayout] = useState(!saved);
  // Once the bank details are saved, close the form and say so (the page reloads with them).
  const [seenPayoutState, setSeenPayoutState] = useState<ActionState>(undefined);
  const [payoutSaved, setPayoutSaved] = useState<string | null>(null);
  if (payoutState !== seenPayoutState) {
    setSeenPayoutState(payoutState);
    if (payoutState?.success) {
      setEditingPayout(false);
      setPayoutSaved(payoutState.success);
    }
  }

  const balance = profile.wallet_balance ?? 0;
  // The creator types the amount in their own currency.
  const currency = currencyForCountry(profile.country);
  const localBalance = inrToLocal(balance, profile.country);
  const [typed, setTyped] = useState("");
  const typedInr = Math.min(localToInr(Number(typed) || 0, profile.country), balance);
  const feeInr = fee ? Math.min(typedInr, Math.round(typedInr * fee.pct) / 100 + fee.flatInr) : 0;
  const hasFee = !!fee && (fee.pct > 0 || fee.flatInr > 0);

  return (
    <div className="card mb-16">
      <div className="card-header">
        <h3>Withdraw Money</h3>
      </div>

      {!saved || editingPayout ? (
        <form action={payoutAction}>
          {payoutState?.error && <div className="auth-error">{payoutState.error}</div>}
          <input type="hidden" name="payout_method" value={method} />
          {method === "iban" ? (
            <>
              <div className="field">
                <label htmlFor="payout_bank_holder_name">Account holder name</label>
                <input id="payout_bank_holder_name" name="payout_bank_holder_name" type="text" defaultValue={profile.payout_bank_holder_name ?? ""} placeholder="As shown on your bank account" required />
              </div>
              <div className="field">
                <label htmlFor="payout_iban">IBAN</label>
                <input
                  id="payout_iban"
                  name="payout_iban"
                  type="text"
                  inputMode="text"
                  autoComplete="off"
                  spellCheck={false}
                  placeholder="AE07 0331 2345 6789 0123 456"
                  defaultValue={formatIban(profile.payout_iban)}
                  required
                />
              </div>
              <div className="input-row">
                <div className="field">
                  <label htmlFor="payout_swift">SWIFT / BIC</label>
                  <input id="payout_swift" name="payout_swift" type="text" autoComplete="off" spellCheck={false} placeholder="NBADAEAA" defaultValue={profile.payout_swift ?? ""} required />
                </div>
                <div className="field">
                  <label htmlFor="payout_bank_name">Bank name</label>
                  <input id="payout_bank_name" name="payout_bank_name" type="text" placeholder="e.g. Emirates NBD" defaultValue={profile.payout_bank_name ?? ""} required />
                </div>
              </div>
              <div className="hint mb-16">International transfers can take 2–5 working days. Your bank may charge a receiving fee.</div>
            </>
          ) : (
            <>
              <div className="field">
                <label htmlFor="payout_bank_holder_name">Account Holder Name</label>
                <input
                  id="payout_bank_holder_name"
                  name="payout_bank_holder_name"
                  type="text"
                  defaultValue={profile.payout_bank_holder_name ?? ""}
                  required
                />
              </div>
              <div className="input-row">
                <div className="field">
                  <label htmlFor="payout_bank_account">Account Number</label>
                  <input id="payout_bank_account" name="payout_bank_account" type="text" defaultValue={profile.payout_bank_account ?? ""} required />
                </div>
                <div className="field">
                  <label htmlFor="payout_bank_ifsc">IFSC</label>
                  <input id="payout_bank_ifsc" name="payout_bank_ifsc" type="text" defaultValue={profile.payout_bank_ifsc ?? ""} required />
                </div>
              </div>
            </>
          )}
          <div style={{ display: "flex", gap: 8 }}>
            <button className="btn btn-gold btn-sm" type="submit" disabled={payoutPending}>
              {payoutPending ? "Saving…" : "Save Payout Details"}
            </button>
            {saved && (
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setEditingPayout(false)}>
                Cancel
              </button>
            )}
          </div>
        </form>
      ) : (
        <>
          <div className="flex justify-between items-center mb-16" style={{ flexWrap: "wrap", gap: 8 }}>
            <div className="text-sm text-muted">
              Payout to:{" "}
              <b style={{ color: "var(--color-text)" }}>
                {profile.payout_method === "iban"
                    ? `${profile.payout_bank_holder_name} · ${maskIban(profile.payout_iban)} · ${profile.payout_bank_name ?? ""}`
                    : `${profile.payout_bank_holder_name} · ••••${(profile.payout_bank_account ?? "").slice(-4)}`}
              </b>
            </div>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => {
                setPayoutSaved(null);
                setEditingPayout(true);
              }}
            >
              Change
            </button>
          </div>
          {payoutSaved && (
            <div className="badge badge-success mb-16" style={{ display: "flex" }}>
              {payoutSaved}
            </div>
          )}
          <form action={withdrawAction}>
            {withdrawState?.error && <div className="auth-error">{withdrawState.error}</div>}
            {withdrawState?.success && (
              <div className="badge badge-success mb-16" style={{ display: "flex" }}>
                {withdrawState.success}
              </div>
            )}
            <div className="field">
              <label htmlFor="amount">Amount ({currency.code})</label>
              <input id="amount" name="amount" type="number" min="0.01" step="0.01" max={localBalance} value={typed} onChange={(e) => setTyped(e.target.value)} placeholder={`Up to ${fmtCurrencyLocalized(balance, profile.country)}`} required />
              {hasFee && (
                <div className="hint">
                  Platform fee: {fee!.pct > 0 ? `${fee!.pct}%` : ""}
                  {fee!.pct > 0 && fee!.flatInr > 0 ? " + " : ""}
                  {fee!.flatInr > 0 ? fmtCurrencyLocalized(fee!.flatInr, profile.country) : ""} per withdrawal.
                  {typedInr > 0 && (
                    <>
                      {" "}
                      Fee <b>{fmtCurrencyLocalized(feeInr, profile.country)}</b> · you receive <b>{fmtCurrencyLocalized(Math.max(0, typedInr - feeInr), profile.country)}</b>.
                    </>
                  )}
                </div>
              )}
              {minInr > 0 && balance > 0 && !hasPending && <div className="hint">Minimum withdrawal: {fmtCurrencyLocalized(minInr, profile.country)}.</div>}
              {balance <= 0 && <div className="hint">Your wallet balance is empty.</div>}
              {hasPending && <div className="hint">You have a withdrawal waiting for approval. You can request another once it is processed.</div>}
            </div>
            <button className="btn btn-gold btn-sm" type="submit" disabled={withdrawPending || balance <= 0 || hasPending}>
              {withdrawPending ? "Requesting…" : "Request Withdrawal"}
            </button>
          </form>
        </>
      )}
    </div>
  );
}
