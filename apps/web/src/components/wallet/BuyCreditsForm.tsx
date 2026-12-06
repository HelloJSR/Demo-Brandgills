"use client";

import { useActionState } from "react";
import { PayButton } from "@/components/wallet/PayButton";
import { buyCredits, type ActionState } from "@/lib/actions/wallet";
import { fmtCurrencyLocalized } from "@/lib/currency";
import type { CreditRateSheetItem } from "@brandgills/shared";
import type { CreditPack } from "@/lib/platform-settings";

const TAG_LABEL: Record<string, string> = {
  popular: "Most Popular",
  best_value: "Best Value",
  max_savings: "Max Savings",
};

function CreditPackageCard({ pkg, country, unlockCost, payments }: { pkg: CreditPack; country: string | null; unlockCost: number; payments?: { enabled: boolean; test: boolean } }) {
  const [state, formAction, pending] = useActionState<ActionState, FormData>(buyCredits, undefined);
  const unlocks = unlockCost > 0 ? Math.floor(pkg.credits / unlockCost) : null;

  return (
    <div className="credit-pkg-card">
      {pkg.tag && <span className={`credit-pkg-tag ${pkg.tag}`}>{TAG_LABEL[pkg.tag]}</span>}
      <div className="credit-pkg-name">{pkg.label}</div>
      <div className="credit-pkg-credits">{pkg.credits} Credits</div>
      {pkg.listInr && pkg.listInr > pkg.priceInr ? (
        <div className="credit-pkg-offer">
          <s aria-label={`Regular price ${fmtCurrencyLocalized(pkg.listInr, country)}`}>{fmtCurrencyLocalized(pkg.listInr, country)}</s>
          <em>{Math.round((1 - pkg.priceInr / pkg.listInr) * 100)}% off</em>
        </div>
      ) : null}
      <div className="credit-pkg-price">{fmtCurrencyLocalized(pkg.priceInr, country)}</div>
      {unlocks !== null && <div className="credit-pkg-goodfor">Good for ~{unlocks} creator unlocks.</div>}
      {state?.error && <div className="auth-error mb-8">{state.error}</div>}
      {state?.success && (
        <div className="badge badge-success mb-8" style={{ display: "flex" }}>
          Added
        </div>
      )}
      {payments?.enabled && pkg.priceInr > 0 ? (
        <PayButton purpose="credits" reference={pkg.id} label={`Buy ${pkg.credits} Credits`} />
      ) : (
        <form action={formAction}>
          <input type="hidden" name="package_id" value={pkg.id} />
          <button type="submit" className="btn btn-gold btn-sm" disabled={pending}>
            {pending ? "Adding…" : `Buy ${pkg.credits} Credits`}
          </button>
        </form>
      )}
    </div>
  );
}

// Packages and credit costs are admin-configured (Admin → Credits &
// Commission) and passed in by the server-rendered wallet page.
export function BuyCreditsForm({
  country,
  packages,
  rateSheet,
  unlockCost,
  payments,
}: {
  payments?: { enabled: boolean; test: boolean };
  country: string | null;
  packages: CreditPack[];
  rateSheet: CreditRateSheetItem[];
  unlockCost: number;
}) {
  return (
    <div className="card mt-16">
      <div className="card-header">
        <h3>Buy Credits</h3>
      </div>
      <p className="text-sm text-muted mb-16">Top up instantly — credits never expire.</p>

      {packages.length === 0 ? (
        <p className="text-sm text-muted mb-16">No credit packages are available right now.</p>
      ) : (
        <div className="credit-pkg-grid">
          {packages.map((pkg) => (
            <CreditPackageCard pkg={pkg} country={country} unlockCost={unlockCost} payments={payments} key={pkg.id} />
          ))}
        </div>
      )}

      {payments?.enabled ? (
        payments.test && <div className="text-xs text-muted mb-16">Test mode — card 4242 4242 4242 4242, any future date, any CVC. No real money moves.</div>
      ) : (
        <div className="text-xs text-muted mb-16">Demo top-up — no payment gateway is connected yet, so credits are added immediately.</div>
      )}

      <div className="card-header" style={{ padding: 0, marginBottom: 10 }}>
        <h3 style={{ fontSize: 13 }}>What Credits Are Used For</h3>
      </div>
      <div className="credit-ratesheet">
        {rateSheet.map((r) => (
          <div className="credit-rate-item" key={r.label}>
            <div className="credit-rate-label">{r.label}</div>
            <div className={`credit-rate-value${r.credits === 0 ? " free" : ""}`}>{r.credits === 0 ? "Free" : `${r.credits} Credits`}</div>
          </div>
        ))}
      </div>
    </div>
  );
}
