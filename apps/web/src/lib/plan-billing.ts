// Monthly / Yearly billing of one membership plan. A plan can carry a yearly
// price (membership_plans.price_yearly_inr, migration 0096): bought that way it
// lasts YEAR_DAYS and comes with a year's worth of its included credits.
// A purchase names the plan as "<planId>" (its own validity) or
// "<planId>:yearly" (the yearly price), so checkout, Stripe and activation all
// agree on what was bought.

export const YEAR_DAYS = 365;
const YEARLY = ":yearly";

export interface PlanRef {
  planId: string;
  yearly: boolean;
}

export function parsePlanRef(reference: string): PlanRef {
  const ref = String(reference ?? "");
  return ref.endsWith(YEARLY) ? { planId: ref.slice(0, -YEARLY.length), yearly: true } : { planId: ref, yearly: false };
}

export function planRef(planId: string, yearly: boolean): string {
  return yearly ? `${planId}${YEARLY}` : planId;
}

/** True when the plan has a yearly price to switch to. */
export function hasYearlyPrice(plan: { price_yearly_inr?: number | null }): boolean {
  return plan.price_yearly_inr !== null && plan.price_yearly_inr !== undefined && Number(plan.price_yearly_inr) > 0;
}

/** How many of the plan's own periods a year holds (12 for a monthly plan). */
export function periodsInYear(durationDays: number): number {
  return Math.max(1, Math.round(YEAR_DAYS / Math.max(1, durationDays)));
}

/** Credits a yearly purchase includes: the plan's credits for every period in the year. */
export function yearlyCredits(plan: { credits_included: number; duration_days: number }): number {
  return Math.round(Number(plan.credits_included || 0) * periodsInYear(plan.duration_days));
}

/** % saved by paying yearly instead of the plan's own price for a year (whole %, or null). */
export function yearlySavingPct(plan: { price_inr: number; duration_days: number; price_yearly_inr?: number | null }): number | null {
  if (!hasYearlyPrice(plan) || !(Number(plan.price_inr) > 0)) return null;
  const full = Number(plan.price_inr) * periodsInYear(plan.duration_days);
  const pct = Math.round((1 - Number(plan.price_yearly_inr) / full) * 100);
  return pct > 0 ? pct : null;
}
