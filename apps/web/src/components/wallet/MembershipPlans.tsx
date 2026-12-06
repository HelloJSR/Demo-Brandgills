"use client";

import { useActionState, useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { Icon } from "@/components/icons/Icon";
import { PayButton } from "@/components/wallet/PayButton";
import { startPlanTrial, subscribeMembership, toggleTrialAutoBilling, type ActionState, type TrialActionState } from "@/lib/actions/wallet";
import { parsePlanTrial, trialEnd, trialLabel, trialNeedsCheckout, trialTerms, type PlanTrial } from "@/lib/plan-trial";
import { fmtDate, nowMs } from "@/lib/format";
import { currencyForCountry, fmtCurrencyLocalized } from "@/lib/currency";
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
  /** The plan's first (shortest) option: the one a trial converts to. */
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
  currentEnds,
  renewNote = false,
}: {
  plan: Offer;
  country: string | null;
  isCurrent: boolean;
  actionLabel: string;
  payments?: { enabled: boolean; test: boolean };
  highlights: string[];
  saving?: number | null;
  /** The trial this member can start on this plan (null = none). */
  trial: PlanTrial | null;
  /** Lines that differ between the plans in view (highlighted). */
  diff: Set<string>;
  /** The included credits differ between the plans in view. */
  creditsDiffer: boolean;
  /** The running plan's end date, shown on its card. */
  currentEnds?: string | null;
  /** Buying this card renews the running plan (days go after its end date). */
  renewNote?: boolean;
}) {
  const [state, formAction, pending] = useActionState<ActionState, FormData>(subscribeMembership.bind(null, plan.ref, undefined), undefined);
  const [trialState, trialAction, trialPending] = useActionState<TrialActionState, FormData>(startPlanTrial.bind(null, plan.id), undefined);
  const pathname = usePathname();
  // A paid trial, or one that saves a card, continues on Stripe.
  useEffect(() => {
    if (trialState?.url) window.location.assign(trialState.url);
  }, [trialState?.url]);
  const money = (inr: number) => fmtCurrencyLocalized(inr, country);
  // The shown price split per month, from the price as shown (₹2,999 every 3 months
  // is ₹999.67 a month, not ₹1,000), keeping paise / fils when it doesn't divide evenly.
  const perMonth = (inr: number, months: number) => {
    const cur = currencyForCountry(country);
    const f = 10 ** cur.decimals;
    const v = Math.round(inr * cur.perInr * f) / f / months;
    const whole = Math.abs(v - Math.round(v)) < 0.005;
    return `${cur.symbol}${v.toLocaleString(cur.locale, { minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: whole ? 0 : 2 })}`;
  };
  const tLabel = trial ? trialLabel(trial, money, nowMs()) : "";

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
  const payClass = trial ? "btn btn-secondary btn-block" : "btn btn-gold btn-block";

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
          {perMonth(o.priceInr, period === "yearly" ? 12 : 3)} a month, paid {period === "yearly" ? "once a year" : "every 3 months"}
        </div>
      )}
      {paid && o.period === "custom" && o.days > 31 && (
        <div className="mp-permonth">
          {perMonth(o.priceInr, o.days / 30)} a month, paid every {o.days} days
        </div>
      )}
      {isCurrent && currentEnds && (
        <div className="mp-valid">
          <Icon name="calendar" size={14} /> Valid until <b>{currentEnds}</b>
          {renewNote ? <small>Renewing adds {o.days} days after this date.</small> : null}
        </div>
      )}
      {plan.credits_included > 0 && (
        <div className={`mp-credits${creditsDiffer ? " diff" : ""}`}>
          <Icon name="ai" size={14} /> {plan.credits_included.toLocaleString("en-IN")} credits included
        </div>
      )}
      {trial && <span className="badge badge-success mp-trial-tag">{tLabel}</span>}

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
        {trial && !trialState?.success && (
          <form action={trialAction}>
            <input type="hidden" name="return" value={pathname} />
            <button type="submit" className="btn btn-gold btn-block" disabled={trialPending || !!trialState?.url}>
              {trialPending || trialState?.url ? (trialNeedsCheckout(trial) ? "Opening secure checkout…" : "Starting…") : trial.type === "paid" ? `Start trial · ${money(trial.priceInr)}` : trial.card ? "Start free trial · add card" : `Start ${tLabel}`}
            </button>
          </form>
        )}
        <div className={trial ? "mp-or-buy" : undefined}>
          {payments?.enabled && paid ? (
            <PayButton purpose="membership" reference={plan.ref} label={trial ? "Buy now" : actionLabel} className={payClass} />
          ) : (
            <form action={formAction}>
              <button type="submit" className={payClass} disabled={pending}>
                {pending ? "Activating…" : trial ? "Buy now" : actionLabel}
              </button>
            </form>
          )}
        </div>
        {trial && <p className="mp-trial-note">{trialTerms(trial, `${money(o.priceInr)} / ${o.per}`)}</p>}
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
  expiresAt = null,
  payments,
  highlights = {},
  trialOk = false,
  onTrial = false,
  trialBilling = null,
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
  /** When the active plan expires (ISO), shown with the days left. */
  expiresAt?: string | null;
  /** This member may start a plan's free trial (once per account). */
  trialOk?: boolean;
  /** The current plan is a free trial. */
  onTrial?: boolean;
  /** The running trial's saved card and auto-billing (null = no card on file). */
  trialBilling?: { plan: string; endsAt: string; autoConvert: boolean; card: boolean } | null;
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
  const endsLabel = active && expiresAt ? fmtDate(expiresAt) : null;
  /** The trial this member can start from this card: the plan's first option only, while it can still start. */
  const trialFor = (o: Offer): PlanTrial | null => {
    if (!trialOk || !o.first || !(Number(o.price_inr) > 0)) return null;
    const t = parsePlanTrial(o as { access?: unknown; trial_days?: number | null });
    return t.enabled && trialEnd(t, nowMs()) ? t : null;
  };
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
          <p>{active && !onTrial ? "A new plan starts the moment you choose it. Renewing your current plan adds its days after the current end date, so you lose nothing by renewing early." : "Pick the plan that fits you. It starts the moment you choose it."}</p>
        </div>
        {active && (
          <span className={`badge ${daysLeft! <= 7 ? "badge-warning" : "badge-success"}`}>
            {currentPlan}
            {onTrial ? " · trial" : ""} · {daysLeft} day{daysLeft === 1 ? "" : "s"} left{endsLabel ? ` · expires ${endsLabel}` : ""}
          </span>
        )}
      </div>
      {active && daysLeft! <= 7 && (
        <p className="text-sm mb-12">{onTrial ? "Your trial ends soon. Buy the plan to keep your benefits." : "Your membership expires soon — renew to keep your benefits."}</p>
      )}
      {trialBilling?.card && <TrialAutoBilling billing={trialBilling} />}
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
            trial={trialFor(p)}
            diff={diff}
            creditsDiffer={creditsDiffer}
            currentEnds={endsLabel}
            renewNote={active && !onTrial && p.name === currentPlan}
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

/** A running trial with a saved card: when it ends and whether the plan is charged then. */
function TrialAutoBilling({ billing }: { billing: { plan: string; endsAt: string; autoConvert: boolean } }) {
  const [on, setOn] = useState(billing.autoConvert);
  const [state, setState] = useState<ActionState>(undefined);
  const [busy, setBusy] = useState(false);
  const ends = new Date(billing.endsAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
  async function flip() {
    setBusy(true);
    const res = await toggleTrialAutoBilling(!on).catch(() => ({ error: "Couldn't reach BrandGills — try again." }));
    setBusy(false);
    setState(res);
    if (res && !res.error) setOn(!on);
  }
  return (
    <div className="mp-autobill">
      <Icon name={on ? "refresh" : "clock"} size={16} />
      <div>
        <b>{on ? `Auto-billing is on` : `Auto-billing is off`}</b>
        <span>{on ? `Your ${billing.plan} trial ends on ${ends}; the plan is then charged to your saved card and continues.` : `Your ${billing.plan} trial ends on ${ends} and access stops then, unless you buy the plan.`}</span>
        {state?.error && <span className="mp-autobill-err">{state.error}</span>}
      </div>
      <button type="button" className="btn btn-secondary btn-sm" onClick={flip} disabled={busy}>
        {busy ? "Saving…" : on ? "Turn off" : "Turn on"}
      </button>
    </div>
  );
}
