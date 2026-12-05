"use client";

import { useActionState, useState } from "react";
import { Icon } from "@/components/icons/Icon";
import { PayButton } from "@/components/wallet/PayButton";
import { startPlanTrial, subscribeMembership, type ActionState } from "@/lib/actions/wallet";
import { fmtCurrencyLocalized } from "@/lib/currency";
import { PLAN_PERIODS, type PlanPeriod } from "@/lib/plan-period";
import { planOptions, planRef, savingVsShortest, type PlanOption } from "@/lib/plan-billing";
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
 * One way to buy a plan: Monthly, Quarterly or Yearly (lib/plan-billing.ts).
 * `price_inr`, `duration_days` and `credits_included` are what this way costs and gives.
 */
interface Offer extends MembershipPlan {
  key: string;
  /** What checkout is told: "<id>" or "<id>:monthly|quarterly|yearly". */
  ref: string;
  option: PlanOption;
  /** The plan's first (shortest) option: the one a free trial is for. */
  first: boolean;
  /** % saved against the plan's shortest option over the same time, or null. */
  saving: number | null;
}

function offersOf(plan: MembershipPlan): Offer[] {
  const options = planOptions(plan);
  return options.map((o, i) => ({
    ...plan,
    key: `${plan.id}:${o.period ?? "own"}`,
    ref: planRef(plan.id, o.period),
    option: o,
    first: i === 0,
    saving: savingVsShortest(options, o),
    price_inr: o.priceInr,
    duration_days: o.days,
    credits_included: o.credits,
  }));
}

/** Lines one plan has that not every plan in view has: these are what tell the plans apart. */
function diffSet(lists: string[][]): Set<string> {
  if (lists.length < 2) return new Set();
  const all = new Set(lists.flat());
  return new Set([...all].filter((line) => !lists.every((l) => l.includes(line))));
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
  diff,
  creditsDiffer,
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
  /** Lines that differ between the plans in view (highlighted). */
  diff: Set<string>;
  /** The included credits differ between the plans in view. */
  creditsDiffer: boolean;
}) {
  const [state, formAction, pending] = useActionState<ActionState, FormData>(subscribeMembership.bind(null, plan.ref, undefined), undefined);
  const [trialState, trialAction, trialPending] = useActionState<ActionState, FormData>(startPlanTrial.bind(null, plan.id), undefined);

  // What the plan includes: the admin's own lines first, then the quantity
  // caps and access perks worked out from the plan's access rules.
  const caps = highlights.filter((h) => /^Up to /i.test(h));
  const perks = [...plan.features, ...highlights.filter((h) => !/^Up to /i.test(h) && !NOT_INCLUDED.test(h))];
  const excluded = highlights.find((h) => NOT_INCLUDED.test(h))?.replace(NOT_INCLUDED, "");
  const hasList = caps.length + perks.length > 0 || !!excluded;
  const o = plan.option;
  const period = o.group;
  const paid = o.priceInr > 0;
  const onOffer = o.listInr > o.priceInr;
  const money = (inr: number) => fmtCurrencyLocalized(inr, country);
  const payClass = trial > 0 ? "btn btn-secondary btn-block" : "btn btn-gold btn-block";

  return (
    <div className={`mp-card${isCurrent ? " current" : ""}${hasList ? "" : " bare"}`}>
      <div className="mp-top">
        <span className="mp-name">{plan.name}</span>
        {isCurrent ? <span className="mp-badge">Current plan</span> : saving ? <span className="badge badge-success">Save {saving}%</span> : null}
      </div>
      {onOffer && (
        <div className="mp-offer">
          <s aria-label={`Regular price ${money(o.listInr)}`}>{money(o.listInr)}</s>
          {o.discountPct ? <em>{o.discountPct}% off</em> : null}
        </div>
      )}
      <div className="mp-price">
        <b>{money(o.priceInr)}</b>
        <span>/ {o.per}</span>
      </div>
      {paid && (period === "quarterly" || period === "yearly") && (
        <div className="mp-permonth">
          {money((o.priceInr / o.days) * 30)} a month, paid {period === "yearly" ? "once a year" : "every 3 months"}
        </div>
      )}
      {plan.credits_included > 0 && (
        <div className={`mp-credits${creditsDiffer ? " diff" : ""}`}>
          <Icon name="ai" size={14} /> {plan.credits_included.toLocaleString("en-IN")} credits included
        </div>
      )}
      {trial > 0 && (
        <span className="badge badge-success mp-trial-tag">{trial}-day free trial</span>
      )}

      {hasList && (
        <ul className="mp-list">
          {caps.map((c) => (
            <li key={c} className={`cap${diff.has(c) ? " diff" : ""}`}>
              <Icon name="checkCircle" size={16} />
              <span>{c}</span>
            </li>
          ))}
          {perks.map((p) => (
            <li key={p} className={diff.has(p) ? "diff" : undefined}>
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
  // Every way to buy each plan: each billing period the admin ticked, at its own price.
  const offers = plans.flatMap(offersOf);
  // Monthly / Quarterly / Yearly / Other tabs: only the periods that have offers, and only when there are two or more.
  const periods = PLAN_PERIODS.filter((p) => offers.some((o) => o.option.group === p.key));
  const currentPeriod = active ? offers.find((o) => o.name === currentPlan && o.first) : undefined;
  const [period, setPeriod] = useState<PlanPeriod>(() => (currentPeriod ? currentPeriod.option.group : periods[0]?.key ?? "monthly"));

  if (plans.length === 0) return null;

  const tabs = periods.length > 1;
  const shown = tabs ? offers.filter((o) => o.option.group === period) : offers;
  // Older plans sold one period each (e.g. "Pro Monthly", "Pro Yearly"): a longer one is measured against its monthly twin.
  const monthly = offers.filter((o) => o.option.group === "monthly");
  const savings: Record<string, number | null> = Object.fromEntries(offers.map((o) => [o.key, o.saving ?? (o.option.group !== "monthly" && o.first ? savingVsMonthly(o, monthly) : null)]));
  const bestSaving = (key: PlanPeriod) => Math.max(0, ...offers.filter((o) => o.option.group === key).map((o) => savings[o.key] ?? 0));

  // What sets the plans in view apart: lines and credits not every plan has.
  const linesOf = (o: Offer) => [...o.features, ...(highlights[o.id] ?? [])];
  const diff = diffSet(shown.map(linesOf));
  const creditsDiffer = shown.length > 1 && new Set(shown.map((o) => o.credits_included)).size > 1;

  const current = active ? offers.find((o) => o.name === currentPlan && o.first) : undefined;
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
      {(diff.size > 0 || creditsDiffer) && (
        <p className="mp-diff-note">
          <i aria-hidden="true" /> Highlighted: what differs between these plans
        </p>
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
            trial={trialOk && p.first && Number(p.price_inr) > 0 ? (p.trial_days ?? 0) : 0}
            diff={diff}
            creditsDiffer={creditsDiffer}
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
