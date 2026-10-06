"use client";

import { useActionState, useState } from "react";
import { PayWithRazorpay } from "@/components/wallet/PayWithRazorpay";
import { fundEscrow, type ActionState } from "@/lib/actions/wallet";
import { currencyForCountry, inrToLocal } from "@/lib/currency";

// Quick top-ups (INR values), converted to the brand's currency and rounded
// to two significant figures so every currency gets tidy numbers.
const QUICK_AMOUNTS_INR = [10000, 50000, 100000, 500000];

function tidy(n: number): number {
  if (n <= 0) return 0;
  const step = 10 ** Math.max(0, Math.floor(Math.log10(n)) - 1);
  return Math.round(n / step) * step;
}

export function FundEscrowForm({ country, razorpay }: { country: string | null; razorpay?: { enabled: boolean; test: boolean } }) {
  const [state, formAction, pending] = useActionState<ActionState, FormData>(fundEscrow, undefined);
  const [amount, setAmount] = useState("");
  const currency = currencyForCountry(country);
  const quickAmounts = QUICK_AMOUNTS_INR.map((inr) => tidy(inrToLocal(inr, country)));

  return (
    <div className="card mb-16">
      <div className="card-header">
        <h3>Top Up Wallet</h3>
      </div>
      <p className="text-sm text-muted mb-16">
        Top up your wallet before posting a paid campaign — the full budget is secured the moment a brief goes live.
      </p>

      {state?.error && <div className="auth-error mb-8">{state.error}</div>}
      {state?.success && (
        <div className="badge badge-success mb-8" style={{ display: "flex" }}>
          {state.success}
        </div>
      )}

      <form action={formAction}>
        <div className="field">
          <label htmlFor="fund_amount">Amount ({currency.code})</label>
          <input id="fund_amount" name="amount" type="number" min="0.01" step="0.01" placeholder="Enter amount" required value={amount} onChange={(e) => setAmount(e.target.value)} />
        </div>
        <div className="flex gap-8 mb-16" style={{ flexWrap: "wrap" }}>
          {quickAmounts.map((amt) => (
            <button
              key={amt}
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => setAmount(String(amt))}
            >
              +{currency.symbol}{amt.toLocaleString(currency.locale)}
            </button>
          ))}
        </div>
        {razorpay?.enabled ? (
          <PayWithRazorpay purpose="wallet_topup" amountLocal={Number(amount)} disabled={!(Number(amount) > 0)} test={razorpay.test} label={`Pay ${Number(amount) > 0 ? `${currency.symbol}${Number(amount).toLocaleString(currency.locale)}` : ""} & add to wallet`.replace("  ", " ")} />
        ) : (
          <button className="btn btn-gold btn-sm" type="submit" disabled={pending}>
            {pending ? "Adding…" : "Add to Wallet"}
          </button>
        )}
      </form>

      {!razorpay?.enabled && <div className="text-xs text-muted mt-16">Demo top-up — no payment gateway is connected yet, so funds are added immediately.</div>}
    </div>
  );
}
