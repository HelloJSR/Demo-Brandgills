"use client";

import { useActionState } from "react";
import { subscribeMembership, type ActionState } from "@/lib/actions/wallet";
import { fmtCurrencyLocalized } from "@/lib/currency";
import type { MembershipPlan } from "@brandgills/shared";

function PlanCard({ plan, country, isCurrent }: { plan: MembershipPlan; country: string | null; isCurrent: boolean }) {
  const [state, formAction, pending] = useActionState<ActionState, FormData>(subscribeMembership.bind(null, plan.id), undefined);
  return (
    <div className={`credit-pkg-card${isCurrent ? " membership-current" : ""}`}>
      {isCurrent && <span className="credit-pkg-tag popular">Current plan</span>}
      <div className="credit-pkg-name">{plan.name}</div>
      <div className="credit-pkg-price">{fmtCurrencyLocalized(Number(plan.price_inr), country)}</div>
      <div className="credit-pkg-goodfor">
        {plan.duration_days} days{plan.credits_included > 0 ? ` · ${plan.credits_included} credits included` : ""}
      </div>
      {plan.features.length > 0 && (
        <ul className="membership-features">
          {plan.features.map((f) => (
            <li key={f}>{f}</li>
          ))}
        </ul>
      )}
      {state?.error && <div className="auth-error mb-8">{state.error}</div>}
      {state?.success && <div className="text-xs mb-8">{state.success}</div>}
      <form action={formAction}>
        <button type="submit" className="btn btn-gold btn-sm" disabled={pending}>
          {pending ? "Activating…" : isCurrent ? "Renew" : "Choose plan"}
        </button>
      </form>
    </div>
  );
}

// Admin-defined plans (Admin → Membership Plans) for this account type.
export function MembershipPlans({
  plans,
  country,
  currentPlan,
  daysLeft,
}: {
  plans: MembershipPlan[];
  country: string | null;
  /** Name of the active plan, or null when none is active. */
  currentPlan: string | null;
  /** Days until the active plan expires (computed on the server). */
  daysLeft: number | null;
}) {
  if (plans.length === 0) return null;
  const active = !!currentPlan && daysLeft !== null;

  return (
    <div className="card mt-16">
      <div className="card-header">
        <h3>Membership Plans</h3>
        {active && (
          <span className={`badge ${daysLeft! <= 7 ? "badge-warning" : "badge-success"}`}>
            {currentPlan} · {daysLeft} day{daysLeft === 1 ? "" : "s"} left
          </span>
        )}
      </div>
      {active && daysLeft! <= 7 &&<p className="text-sm mb-12">Your membership expires soon — renew to keep your benefits.</p>}
      <div className="credit-pkg-grid">
        {plans.map((p) => (
          <PlanCard key={p.id} plan={p} country={country} isCurrent={active && p.name === currentPlan} />
        ))}
      </div>
      <div className="text-xs text-muted">Demo activation — no payment gateway is connected yet, so plans activate immediately.</div>
    </div>
  );
}
