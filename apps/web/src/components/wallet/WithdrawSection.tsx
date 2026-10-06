"use client";

import { useActionState, useState } from "react";
import { savePayoutDetails, requestWithdrawal, type ActionState } from "@/lib/actions/wallet";
import type { Profile } from "@brandgills/shared";
import { currencyForCountry, fmtCurrencyLocalized, inrToLocal, localToInr } from "@/lib/currency";
import { formatIban, maskIban } from "@/lib/iban";

type Method = "upi" | "bank" | "iban";

export function WithdrawSection({ profile, fee }: { profile: Profile; /** Platform fee rule for withdrawals (INR for the flat part). */ fee?: { pct: number; flatInr: number } }) {
  const [payoutState, payoutAction, payoutPending] = useActionState<ActionState, FormData>(savePayoutDetails, undefined);
  const [withdrawState, withdrawAction, withdrawPending] = useActionState<ActionState, FormData>(requestWithdrawal, undefined);
  // UPI and Indian bank transfers only exist for India; everyone else is paid to an IBAN.
  const inIndia = (profile.country ?? "IN") === "IN";
  const [method, setMethod] = useState<Method>(profile.payout_method ?? (inIndia ? "upi" : "iban"));
  const [editingPayout, setEditingPayout] = useState(!profile.payout_method);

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

      {!profile.payout_method || editingPayout ? (
        <form action={payoutAction}>
          {payoutState?.error && <div className="auth-error">{payoutState.error}</div>}
          <div className="field">
            <label htmlFor="payout_method">Payout Method</label>
            <select id="payout_method" name="payout_method" value={method} onChange={(e) => setMethod(e.target.value as Method)}>
              {(inIndia || method === "upi") && <option value="upi">UPI</option>}
              {(inIndia || method === "bank") && <option value="bank">Bank account (India · IFSC)</option>}
              <option value="iban">International bank (IBAN / SWIFT)</option>
            </select>
          </div>
          {method === "upi" ? (
            <div className="field">
              <label htmlFor="payout_upi_id">UPI ID</label>
              <input
                id="payout_upi_id"
                name="payout_upi_id"
                type="text"
                placeholder="yourname@bank"
                defaultValue={profile.payout_upi_id ?? ""}
                required
              />
            </div>
          ) : method === "iban" ? (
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
            {profile.payout_method && (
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
                {profile.payout_method === "upi"
                  ? profile.payout_upi_id
                  : profile.payout_method === "iban"
                    ? `${profile.payout_bank_holder_name} · ${maskIban(profile.payout_iban)} · ${profile.payout_bank_name ?? ""}`
                    : `${profile.payout_bank_holder_name} · ••••${(profile.payout_bank_account ?? "").slice(-4)}`}
              </b>
            </div>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setEditingPayout(true)}>
              Change
            </button>
          </div>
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
            </div>
            <button className="btn btn-gold btn-sm" type="submit" disabled={withdrawPending || balance <= 0}>
              {withdrawPending ? "Requesting…" : "Request Withdrawal"}
            </button>
            {balance <= 0 && <div className="hint mt-8">Your wallet balance is empty.</div>}
          </form>
        </>
      )}
    </div>
  );
}
