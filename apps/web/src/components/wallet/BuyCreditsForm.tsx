"use client";

import { useActionState } from "react";
import { buyCredits, type ActionState } from "@/lib/actions/wallet";
import { fmtCurrencyLocalized } from "@/lib/currency";
import { CREDIT_PACKAGES, CREDIT_RATE_SHEET, type CreditPackage } from "@brandgills/shared";

const TAG_LABEL: Record<string, string> = {
  popular: "Most Popular",
  best_value: "Best Value",
  max_savings: "Max Savings",
};

function CreditPackageCard({ pkg, country }: { pkg: CreditPackage; country: string | null }) {
  const [state, formAction, pending] = useActionState<ActionState, FormData>(buyCredits, undefined);
  const unlocks = Math.floor(pkg.credits / (CREDIT_RATE_SHEET[0]?.credits || 1));

  return (
    <div className="credit-pkg-card">
      {pkg.tag && <span className={`credit-pkg-tag ${pkg.tag}`}>{TAG_LABEL[pkg.tag]}</span>}
      <div className="credit-pkg-name">{pkg.label}</div>
      <div className="credit-pkg-credits">{pkg.credits} Credits</div>
      <div className="credit-pkg-price">{fmtCurrencyLocalized(pkg.priceInr, country)}</div>
      <div className="credit-pkg-goodfor">Good for ~{unlocks} creator unlocks.</div>
      {state?.error && <div className="auth-error mb-8">{state.error}</div>}
      {state?.success && (
        <div className="badge badge-success mb-8" style={{ display: "flex" }}>
          Added
        </div>
      )}
      <form action={formAction}>
        <input type="hidden" name="package_id" value={pkg.id} />
        <button type="submit" className="btn btn-gold btn-sm" disabled={pending}>
          {pending ? "Adding…" : `Buy ${pkg.credits} Credits`}
        </button>
      </form>
    </div>
  );
}

export function BuyCreditsForm({ country }: { country: string | null }) {
  return (
    <div className="card mt-16">
      <div className="card-header">
        <h3>Buy Credits</h3>
      </div>
      <p className="text-sm text-muted mb-16">Top up instantly — credits never expire.</p>

      <div className="credit-pkg-grid">
        {CREDIT_PACKAGES.map((pkg) => (
          <CreditPackageCard pkg={pkg} country={country} key={pkg.id} />
        ))}
      </div>

      <div className="text-xs text-muted mb-16">Demo top-up — no payment gateway is connected yet, so credits are added immediately.</div>

      <div className="card-header" style={{ padding: 0, marginBottom: 10 }}>
        <h3 style={{ fontSize: 13 }}>What Credits Are Used For</h3>
      </div>
      <div className="credit-ratesheet">
        {CREDIT_RATE_SHEET.map((r) => (
          <div className="credit-rate-item" key={r.label}>
            <div className="credit-rate-label">{r.label}</div>
            <div className={`credit-rate-value${r.credits === 0 ? " free" : ""}`}>{r.credits === 0 ? "Free" : `${r.credits} Credits`}</div>
          </div>
        ))}
      </div>
    </div>
  );
}
