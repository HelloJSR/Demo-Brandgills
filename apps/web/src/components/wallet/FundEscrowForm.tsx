"use client";

import { useActionState } from "react";
import { fundEscrow, type ActionState } from "@/lib/actions/wallet";
import { fmtCurrencyLocalized } from "@/lib/currency";

const QUICK_AMOUNTS = [10000, 50000, 100000, 500000];

export function FundEscrowForm({ country }: { country: string | null }) {
  const [state, formAction, pending] = useActionState<ActionState, FormData>(fundEscrow, undefined);

  return (
    <div className="card mb-16">
      <div className="card-header">
        <h3>Fund Escrow Wallet</h3>
      </div>
      <p className="text-sm text-muted mb-16">
        Top up your wallet before posting a paid campaign — the full budget is locked into escrow the moment a brief goes live.
      </p>

      {state?.error && <div className="auth-error mb-8">{state.error}</div>}
      {state?.success && (
        <div className="badge badge-success mb-8" style={{ display: "flex" }}>
          {state.success}
        </div>
      )}

      <form action={formAction}>
        <div className="field">
          <label htmlFor="fund_amount">Amount</label>
          <input id="fund_amount" name="amount" type="number" min="1" step="1" placeholder="Enter amount" required />
        </div>
        <div className="flex gap-8 mb-16" style={{ flexWrap: "wrap" }}>
          {QUICK_AMOUNTS.map((amt) => (
            <button
              key={amt}
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => {
                const input = document.getElementById("fund_amount") as HTMLInputElement | null;
                if (input) input.value = String(amt);
              }}
            >
              +{fmtCurrencyLocalized(amt, country)}
            </button>
          ))}
        </div>
        <button className="btn btn-gold btn-sm" type="submit" disabled={pending}>
          {pending ? "Adding…" : "Add to Escrow Wallet"}
        </button>
      </form>

      <div className="text-xs text-muted mt-16">Demo top-up — no payment gateway is connected yet, so funds are added immediately.</div>
    </div>
  );
}
