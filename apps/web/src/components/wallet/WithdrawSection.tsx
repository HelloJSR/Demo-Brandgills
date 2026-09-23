"use client";

import { useActionState, useState } from "react";
import { savePayoutDetails, requestWithdrawal, type ActionState } from "@/lib/actions/wallet";
import type { Profile } from "@brandgills/shared";
import { currencyForCountry, fmtCurrencyLocalized, inrToLocal } from "@/lib/currency";

export function WithdrawSection({ profile }: { profile: Profile }) {
  const [payoutState, payoutAction, payoutPending] = useActionState<ActionState, FormData>(savePayoutDetails, undefined);
  const [withdrawState, withdrawAction, withdrawPending] = useActionState<ActionState, FormData>(requestWithdrawal, undefined);
  const [method, setMethod] = useState<"upi" | "bank">(profile.payout_method ?? "upi");
  const [editingPayout, setEditingPayout] = useState(!profile.payout_method);

  const balance = profile.wallet_balance ?? 0;
  // The creator types the amount in their own currency.
  const currency = currencyForCountry(profile.country);
  const localBalance = inrToLocal(balance, profile.country);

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
            <select id="payout_method" name="payout_method" value={method} onChange={(e) => setMethod(e.target.value as "upi" | "bank")}>
              <option value="upi">UPI</option>
              <option value="bank">Bank Account</option>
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
              <input id="amount" name="amount" type="number" min="0.01" step="0.01" max={localBalance} placeholder={`Up to ${fmtCurrencyLocalized(balance, profile.country)}`} required />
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
