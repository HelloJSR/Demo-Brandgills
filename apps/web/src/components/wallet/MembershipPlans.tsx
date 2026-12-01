"use client";

import { useActionState, useState } from "react";
import { Icon } from "@/components/icons/Icon";
import { PayButton } from "@/components/wallet/PayButton";
import { startPlanTrial, subscribeMembership, type ActionState } from "@/lib/actions/wallet";
import { fmtCurrencyLocalized } from "@/lib/currency";
import { PLAN_PERIODS, perLabel, planPeriod, type PlanPeriod } from "@/lib/plan-period";
import { hasYearlyPrice, planRef, YEAR_DAYS, yearlyCredits, yearlySavingPct } from "@/lib/plan-billing";
import type { MembershipPlan } from "@brandgills/shared";

const NOT_INCLUDED = /^Not included:\s*/i;

/** The plan's name without "Monthly", "Quarterly", "Yearly" … so plans of one tier can be matched across periods. */
const baseName = (name: string) =>
  name
    .toLowerCase()
    .replace(/\b(monthly|month|quarterly|quarter|yearly|year|annual|annually)\b/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/** How much a longer plan saves against the monthly plan of the same tier, over the same time (whole %), or null. */
function savingVsMonthly(plan: MembershipPlan, monthly: MembershipPlan[]): number | null {
  const twin = monthly.find((m) => baseName(m.name) === baseName(plan.name));
  if (!twin || !(Number(twin.price_inr) > 0)) return null;
  const sameTime = (Number(twin.price_inr) / twin.duration_days) * plan.duration_days;
  const pct = Math.round((1 - Number(plan.price_inr) / sameTime) * 100);
  return pct > 0 ? pct : null;
}

/**
 * One way to buy a plan: for its own validity, or (yearly) at its yearly price.
 * `price_inr`, `duration_days` and `credits_included` are what this way costs and gives.
 */
interface Offer extends MembershipPlan {
  key: string;
  /** What checkout is told: the plan id, or "<id>:yearly". */
  ref: string;
  yearly: boolean;
}

function offersOf(plan: MembershipPlan): Offer[] {
  const own: Offer = { ...plan, key: plan.id, ref: plan.id, yearly: false };
  // A plan that already runs a year needs no separate yearly price.
  if (!hasYearlyPrice(plan) || planPeriod(plan.duration_days) === "yearly") return [own];
  return [
    own,
    {
      ...plan,
      key: `${plan.id}:yearly`,
      ref: planRef(plan.id, true),
      yearly: true,
      price_inr: Number(plan.price_yearly_inr),
      duration_days: YEAR_DAYS,
      credits_included: yearlyCredits(plan),
    },
  ];
}

function PlanCard({
  plan,
  country,
  isCurrent,
  actionLabel,
  payments,
  highlights,
  saving,
  trial,
}: {
  plan: Offer;
  country: string | null;
  isCurrent: boolean;
  actionLabel: string;
  payments?: { enabled: boolean; test: boolean };
  highlights: string[];
  saving?: number | null;
  /** Free trial days this member can start on this plan (0 = none). */
  trial: number;
}) {
  const [state, formAction, pending] = useActionState<ActionState, FormData>(subscribeMembership.bind(null, plan.ref, undefined), undefined);
  const [trialState, trialAction, trialPending] = useActionState<ActionState, FormData>(startPlanTrial.bind(null, plan.id), undefined);

  // What the plan includes: the admin's own lines first, then the quantity
  // caps and access perks worked out from the plan's access rules.
  const caps = highlights.filter((h) => /^Up to /i.test(h));
  const perks = [...plan.features, ...highlights.filter((h) => !/^Up to /i.test(h) && !NOT_INCLUDED.test(h))];
  const excluded = highlights.find((h) => NOT_INCLUDED.test(h))?.replace(NOT_INCLUDED, "");
  const hasList = caps.length + perks.length > 0 || !!excluded;
  const period = planPeriod(plan.duration_days);
  const paid = Number(plan.price_inr) > 0;
  const payClass = trial > 0 ? "btn btn-secondary btn-block" : "btn btn-gold btn-block";

  return (
    <div className={`mp-card${isCurrent ? " current" : ""}${hasList ? "" : " bare"}`}>
      <div className="mp-top">
        <span className="mp-name">{plan.name}</span>
        {isCurrent ? <span className="mp-badge">Current plan</span> : saving ? <span className="badge badge-success">Save {saving}%</span> : null}
      </div>
      <div className="mp-price">
        <b>{fmtCurrencyLocalized(Number(plan.price_inr), country)}</b>
        <span>/ {perLabel(plan.duration_days)}</span>
      </div>
      {paid && (period === "quarterly" || period === "yearly") && (
        <div className="mp-permonth">
          {fmtCurrencyLocalized((Number(plan.price_inr) / plan.duration_days) * 30, country)} a month, paid {period === "yearly" ? "once a year" : "every 3 months"}
        </div>
      )}
      {plan.credits_included > 0 && (
        <div className="mp-credits">
          <Icon name="ai" size={14} /> {plan.credits_included.toLocaleString("en-IN")} credits included
        </div>
      )}
      {trial > 0 && (
        <span className="badge badge-success mp-trial-tag">{trial}-day free trial</span>
      )}

      {hasList && (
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
      )}

      <div className="mp-action">
        {state?.error && <div className="auth-error mb-8">{state.error}</div>}
        {state?.success && <div className="mp-ok">{state.success}</div>}
        {trialState?.error && <div className="auth-error mb-8">{trialState.error}</div>}
        {trialState?.success && <div className="mp-ok">{trialState.success}</div>}
        {trial > 0 && !trialState?.success && (
          <form action={trialAction}>
            <button type="submit" className="btn btn-gold btn-block" disabled={trialPending}>
              {trialPending ? "Starting…" : `Start ${trial}-day free trial`}
            </button>
          </form>
        )}
        <div className={trial > 0 ? "mp-or-buy" : undefined}>
          {payments?.enabled && paid ? (
            <PayButton purpose="membership" reference={plan.ref} label={trial > 0 ? "Buy now" : actionLabel} className={payClass} />
          ) : (
            <form action={formAction}>
              <button type="submit" className={payClass} disabled={pending}>
                {pending ? "Activating…" : trial > 0 ? "Buy now" : actionLabel}
              </button>
            </form>
          )}
        </div>
        {trial > 0 && <p className="mp-trial-note">Free for {trial} days, no payment now. After that, buy the plan to keep it.</p>}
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
  trialOk = false,
  onTrial = false,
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
  /** This member may start a plan's free trial (once per account). */
  trialOk?: boolean;
  /** The current plan is a free trial. */
  onTrial?: boolean;
}) {
  const active = !!currentPlan && daysLeft !== null;
  // Every way to buy each plan: its own validity, plus its yearly price when it has one.
  const offers = plans.flatMap(offersOf);
  // Monthly / Quarterly / Yearly / Other tabs: only the periods that have offers, and only when there are two or more.
  const periods = PLAN_PERIODS.filter((p) => offers.some((o) => planPeriod(o.duration_days) === p.key));
  const currentPeriod = active ? plans.find((p) => p.name === currentPlan) : undefined;
  const [period, setPeriod] = useState<PlanPeriod>(() => (currentPeriod ? planPeriod(currentPeriod.duration_days) : periods[0]?.key ?? "monthly"));

  if (plans.length === 0) return null;

  const tabs = periods.length > 1;
  const shown = tabs ? offers.filter((o) => planPeriod(o.duration_days) === period) : offers;
  const monthly = plans.filter((p) => planPeriod(p.duration_days) === "monthly");
  // Saving: a yearly price against a year of the plan's own price; a plan that runs longer against its monthly twin.
  const savings: Record<string, number | null> = Object.fromEntries(
    offers.filter((o) => planPeriod(o.duration_days) !== "monthly").map((o) => [o.key, o.yearly ? yearlySavingPct(plans.find((p) => p.id === o.id)!) : savingVsMonthly(o, monthly)]),
  );
  const bestSaving = (key: PlanPeriod) => Math.max(0, ...offers.filter((o) => planPeriod(o.duration_days) === key).map((o) => savings[o.key] ?? 0));

  const current = active ? plans.find((p) => p.name === currentPlan) : undefined;
  /** What choosing this plan does for this member. */
  const actionFor = (plan: MembershipPlan) => {
    if (!active) return "Choose plan";
    if (plan.name === currentPlan) return onTrial ? "Buy this plan" : "Renew plan";
    if (onTrial) return "Choose plan";
    // Compared per day, so a yearly price isn't mistaken for a bigger plan.
    const perDay = (p: { price_inr: number; duration_days: number }) => Number(p.price_inr) / Math.max(1, p.duration_days);
    return current && perDay(plan) <= perDay(current) ? "Switch to this plan" : "Upgrade membership";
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
            {currentPlan}
            {onTrial ? " · free trial" : ""} · {daysLeft} day{daysLeft === 1 ? "" : "s"} left
          </span>
        )}
      </div>
      {active && daysLeft! <= 7 && (
        <p className="text-sm mb-12">{onTrial ? "Your free trial ends soon. Buy the plan to keep your benefits." : "Your membership expires soon — renew to keep your benefits."}</p>
      )}
      {tabs && (
        <div className="fx-tabs mp-billing" role="tablist" aria-label="Billing period">
          {periods.map((p) => {
            const save = bestSaving(p.key);
            return (
              <button key={p.key} type="button" role="tab" aria-selected={period === p.key} className={period === p.key ? "active" : ""} onClick={() => setPeriod(p.key)}>
                {p.label}
                {save > 0 && (
                  <span>
                    <i className="mp-save-word">Save </i>
                    <i className="mp-save-minus">−</i>
                    {save}%
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}
      <div className={`mp-grid${shown.length === 1 ? " one" : ""}`}>
        {shown.map((p) => (
          <PlanCard
            key={p.key}
            plan={p}
            country={country}
            isCurrent={active && p.name === currentPlan}
            actionLabel={actionFor(p)}
            payments={payments}
            highlights={highlights[p.id] ?? []}
            saving={savings[p.key]}
            trial={trialOk && Number(p.price_inr) > 0 ? (p.trial_days ?? 0) : 0}
          />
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
