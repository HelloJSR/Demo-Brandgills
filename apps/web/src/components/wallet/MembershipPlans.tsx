"use client";

import { useActionState } from "react";
import { Icon } from "@/components/icons/Icon";
import { PayButton } from "@/components/wallet/PayButton";
import { subscribeMembership, type ActionState } from "@/lib/actions/wallet";
import { fmtCurrencyLocalized } from "@/lib/currency";
import type { MembershipPlan } from "@brandgills/shared";

const NOT_INCLUDED = /^Not included:\s*/i;

function PlanCard({ plan, country, isCurrent, actionLabel, payments, highlights }: { plan: MembershipPlan; country: string | null; isCurrent: boolean; actionLabel: string; payments?: { enabled: boolean; test: boolean }; highlights: string[] }) {
  const [state, formAction, pending] = useActionState<ActionState, FormData>(subscribeMembership.bind(null, plan.id, undefined), undefined);

  // What the plan includes: the admin's own lines first, then the quantity
  // caps and access perks worked out from the plan's access rules.
  const caps = highlights.filter((h) => /^Up to /i.test(h));
  const perks = [...plan.features, ...highlights.filter((h) => !/^Up to /i.test(h) && !NOT_INCLUDED.test(h))];
  const excluded = highlights.find((h) => NOT_INCLUDED.test(h))?.replace(NOT_INCLUDED, "");

  return (
    <div className={`mp-card${isCurrent ? " current" : ""}`}>
      <div className="mp-top">
        <span className="mp-name">{plan.name}</span>
        {isCurrent && <span className="mp-badge">Current plan</span>}
      </div>
      <div className="mp-price">
        <b>{fmtCurrencyLocalized(Number(plan.price_inr), country)}</b>
        <span>/ {plan.duration_days} days</span>
      </div>
      {plan.credits_included > 0 && (
        <div className="mp-credits">
          <Icon name="ai" size={14} /> {plan.credits_included.toLocaleString("en-IN")} credits included
        </div>
      )}

      <ul className="mp-list">
        {caps.map((c) => (
          <li key={c} className="cap">
            <Icon name="checkCircle" size={16} />
            <span>{c}</span>
          </li>
        ))}
        {perks.map((p) => (
          <li key={p}>
            <Icon name="check" size={16} />
            <span>{p}</span>
          </li>
        ))}
        {excluded && (
          <li className="off">
            <Icon name="close" size={16} />
            <span>Not included: {excluded}</span>
          </li>
        )}
      </ul>

      <div className="mp-action">
        {state?.error && <div className="auth-error mb-8">{state.error}</div>}
        {state?.success && <div className="mp-ok">{state.success}</div>}
        {payments?.enabled && Number(plan.price_inr) > 0 ? (
          <PayButton purpose="membership" reference={plan.id} label={actionLabel} />
        ) : (
          <form action={formAction}>
            <button type="submit" className="btn btn-gold btn-block" disabled={pending}>
              {pending ? "Activating…" : actionLabel}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}

// Admin-defined plans (Admin → Membership Plans) for this account type.
export function MembershipPlans({
  plans,
  country,
  currentPlan,
  daysLeft,
  payments,
  highlights = {},
}: {
  payments?: { enabled: boolean; test: boolean };
  /** Plain-language perks per plan id (from the plan's access rules). */
  highlights?: Record<string, string[]>;
  plans: MembershipPlan[];
  country: string | null;
  /** Name of the active plan, or null when none is active. */
  currentPlan: string | null;
  /** Days until the active plan expires (computed on the server). */
  daysLeft: number | null;
}) {
  const active = !!currentPlan && daysLeft !== null;

  if (plans.length === 0) return null;

  const current = active ? plans.find((p) => p.name === currentPlan) : undefined;
  /** What choosing this plan does for this member. */
  const actionFor = (plan: MembershipPlan) => {
    if (!active) return "Choose plan";
    if (plan.name === currentPlan) return "Renew plan";
    return current && Number(plan.price_inr) <= Number(current.price_inr) ? "Switch to this plan" : "Upgrade membership";
  };

  return (
    <section className="mp-section">
      <div className="mp-head">
        <div>
          <h3>{active ? "Plans" : "Choose your plan"}</h3>
          <p>Pick the plan that fits you. It starts the moment you choose it.</p>
        </div>
        {active && (
          <span className={`badge ${daysLeft! <= 7 ? "badge-warning" : "badge-success"}`}>
            {currentPlan} · {daysLeft} day{daysLeft === 1 ? "" : "s"} left
          </span>
        )}
      </div>
      {active && daysLeft! <= 7 && <p className="text-sm mb-12">Your membership expires soon — renew to keep your benefits.</p>}
      <div className="mp-grid">
        {plans.map((p) => (
          <PlanCard key={p.id} plan={p} country={country} isCurrent={active && p.name === currentPlan} actionLabel={actionFor(p)} payments={payments} highlights={highlights[p.id] ?? []} />
        ))}
      </div>
      <p className="mp-note">
        {payments?.enabled
          ? payments.test
            ? "Test mode — card 4242 4242 4242 4242, any future date, any CVC. No real money moves."
            : "Secure checkout by Stripe."
          : "Demo activation — no payment gateway is connected yet, so plans activate immediately."}
      </p>
    </section>
  );
}
