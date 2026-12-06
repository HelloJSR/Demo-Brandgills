// How a membership plan is billed: Monthly, Quarterly, Yearly and/or Custom (a
// number of days the admin sets), each at its own actual price and,
// optionally, its own discount price.
//
// The admin ticks the periods a plan is sold for and types an actual price and
// a discount price for each (Admin → Membership Plans → plan). Plans saved with
// the older plan-wide discount (a % or an amount off every price) still read it. That is kept in membership_plans.access
// under "billing", so no migration is needed. price_inr / duration_days keep
// the first ticked period (list price), so older screens still read sensibly.
//
// Plans saved before this keep working: their own validity at price_inr, plus
// the yearly price (price_yearly_inr, migration 0096) when they have one.
//
// A purchase names the plan as "<planId>" (its first option) or
// "<planId>:monthly" / ":quarterly" / ":yearly" / ":custom", so checkout, Stripe and
// activation all agree on what was bought.

import { planPeriod, perLabel, type PlanPeriod } from "@/lib/plan-period";

export const YEAR_DAYS = 365;

export type BillingPeriod = "monthly" | "quarterly" | "yearly" | "custom";

/** Custom: its days come from the plan (billing.customDays); 30 is only a placeholder. */
export const BILLING_PERIODS: { key: BillingPeriod; label: string; days: number; months: number; per: string }[] = [
  { key: "monthly", label: "Monthly", days: 30, months: 1, per: "month" },
  { key: "quarterly", label: "Quarterly", days: 90, months: 3, per: "3 months" },
  { key: "yearly", label: "Yearly", days: YEAR_DAYS, months: 12, per: "year" },
  { key: "custom", label: "Custom", days: 30, months: 1, per: "30 days" },
];

/** Longest custom period an admin can set (3 years). */
export const MAX_CUSTOM_DAYS = 1095;

const isBillingPeriod = (v: unknown): v is BillingPeriod => v === "monthly" || v === "quarterly" || v === "yearly" || v === "custom";

/** "Monthly", "Quarterly", "Yearly", or "45 days" for a custom option. */
export function billingLabel(period: BillingPeriod | null, days: number): string {
  if (period && period !== "custom") return BILLING_PERIODS.find((p) => p.key === period)!.label;
  return `${days} day${days === 1 ? "" : "s"}`;
}

export interface PlanDiscount {
  /** "pct" = value is a % off; "amount" = value is INR off each price. */
  type: "pct" | "amount";
  value: number;
}

export interface PlanBilling {
  /** INR list price per ticked period. */
  periods: Partial<Record<BillingPeriod, number>>;
  /** INR discount price per period, below its list price; missing = no discount. */
  offers: Partial<Record<BillingPeriod, number>>;
  /** Older plans: one discount on every price. Not used when a period has an offer. */
  discount: PlanDiscount | null;
  /** How many days the Custom option lasts (set when it is ticked). */
  customDays?: number;
  /** Admin form only: the discounts were typed as % off (pct), not as prices. */
  mode?: "price" | "pct";
  pct?: Partial<Record<BillingPeriod, number>>;
}

type PlanLike = {
  id?: string;
  price_inr: number | string;
  duration_days: number;
  credits_included?: number | null;
  price_yearly_inr?: number | string | null;
  access?: unknown;
};

const round2 = (n: number) => Math.round(n * 100) / 100;

/** The plan's billing set-up, or null for a plan saved before periods existed. */
export function parsePlanBilling(plan: { access?: unknown } | null | undefined): PlanBilling | null {
  const access = plan?.access && typeof plan.access === "object" ? (plan.access as Record<string, unknown>) : null;
  const raw = access?.billing && typeof access.billing === "object" ? (access.billing as Record<string, unknown>) : null;
  if (!raw) return null;
  const rawPeriods = raw.periods && typeof raw.periods === "object" ? (raw.periods as Record<string, unknown>) : {};
  const cd = Math.round(Number(raw.customDays));
  const customDays = cd >= 1 && cd <= MAX_CUSTOM_DAYS ? cd : undefined;
  const periods: PlanBilling["periods"] = {};
  for (const p of BILLING_PERIODS) {
    if (p.key === "custom" && customDays === undefined) continue;
    const n = Number(rawPeriods[p.key]);
    if (rawPeriods[p.key] !== null && rawPeriods[p.key] !== undefined && Number.isFinite(n) && n >= 0) periods[p.key] = n;
  }
  if (Object.keys(periods).length === 0) return null;
  const rawOffers = raw.offers && typeof raw.offers === "object" ? (raw.offers as Record<string, unknown>) : {};
  const offers: PlanBilling["offers"] = {};
  for (const p of BILLING_PERIODS) {
    const list = periods[p.key];
    const v = rawOffers[p.key];
    const n = Number(v);
    if (list !== undefined && v !== null && v !== undefined && v !== "" && Number.isFinite(n) && n >= 0 && n < list) offers[p.key] = n;
  }
  const d = raw.discount && typeof raw.discount === "object" ? (raw.discount as Record<string, unknown>) : null;
  const dv = Number(d?.value);
  const discount: PlanDiscount | null =
    d && (d.type === "pct" || d.type === "amount") && Number.isFinite(dv) && dv > 0 ? { type: d.type, value: d.type === "pct" ? Math.min(100, dv) : dv } : null;
  return { periods, offers, discount, ...(customDays !== undefined && periods.custom !== undefined ? { customDays } : {}) };
}

/** A price after the plan's discount. */
export function applyPlanDiscount(listInr: number, discount: PlanDiscount | null): number {
  if (!discount || !(listInr > 0)) return round2(Math.max(0, listInr));
  if (discount.type === "pct") return round2(Math.max(0, listInr * (1 - discount.value / 100)));
  return round2(Math.max(0, listInr - discount.value));
}

/** One way to buy a plan. */
export interface PlanOption {
  /** The billing period, or null for an older plan's own (custom) validity. */
  period: BillingPeriod | null;
  /** Monthly / Quarterly / Yearly / custom, for grouping into tabs. */
  group: PlanPeriod;
  days: number;
  /** "month", "3 months", "year" or "45 days" (a custom option always shows its days). */
  per: string;
  credits: number;
  /** Price before the discount. */
  listInr: number;
  /** What is charged. */
  priceInr: number;
  /** % the discount takes off (whole %), or null when there is none. */
  discountPct: number | null;
}

function option(period: BillingPeriod | null, days: number, credits: number, listInr: number, discount: PlanDiscount | null, offerInr?: number): PlanOption {
  const priceInr = offerInr !== undefined ? round2(offerInr) : applyPlanDiscount(listInr, discount);
  const pct = listInr > 0 && priceInr < listInr ? Math.round((1 - priceInr / listInr) * 100) : null;
  return {
    period,
    group: period ?? planPeriod(days),
    days,
    per: period === "custom" ? `${days} day${days === 1 ? "" : "s"}` : period ? BILLING_PERIODS.find((p) => p.key === period)!.per : perLabel(days),
    credits,
    listInr: round2(listInr),
    priceInr,
    discountPct: pct && pct > 0 ? pct : null,
  };
}

/** Every way the plan can be bought, shortest first. Never empty. */
export function planOptions(plan: PlanLike): PlanOption[] {
  const billing = parsePlanBilling(plan);
  const perMonth = Number(plan.credits_included || 0);
  if (billing) {
    return BILLING_PERIODS.filter((p) => billing.periods[p.key] !== undefined).map((p) => {
      // Custom: its own days, and credits for the months it covers (30 days = a month).
      const days = p.key === "custom" ? billing.customDays! : p.days;
      const months = p.key === "custom" ? days / 30 : p.months;
      return option(p.key, days, Math.round(perMonth * months), Number(billing.periods[p.key]), billing.discount, billing.offers[p.key]);
    });
  }
  // A plan saved before billing periods: its own validity, plus its yearly price.
  const days = Number(plan.duration_days) || 30;
  const own = planPeriod(days);
  const out = [option(own === "custom" ? null : own, days, perMonth, Number(plan.price_inr), null)];
  if (hasYearlyPrice(plan) && own !== "yearly") out.push(option("yearly", YEAR_DAYS, yearlyCredits({ credits_included: perMonth, duration_days: days }), Number(plan.price_yearly_inr), null));
  return out;
}

/** The option a purchase names: a period, or the plan's first option. Null when the plan isn't sold that way. */
export function planOption(plan: PlanLike, period: BillingPeriod | null): PlanOption | null {
  const all = planOptions(plan);
  if (!period) return all[0];
  return all.find((o) => o.period === period) ?? null;
}

export interface PlanRef {
  planId: string;
  period: BillingPeriod | null;
}

export function parsePlanRef(reference: string): PlanRef {
  const ref = String(reference ?? "");
  const i = ref.lastIndexOf(":");
  if (i > 0 && isBillingPeriod(ref.slice(i + 1))) return { planId: ref.slice(0, i), period: ref.slice(i + 1) as BillingPeriod };
  return { planId: ref, period: null };
}

export function planRef(planId: string, period: BillingPeriod | null): string {
  return period ? `${planId}:${period}` : planId;
}

/** " (quarterly)" / " (45 days)" for receipts and history; empty for the plan's own validity. */
export function periodSuffix(period: BillingPeriod | null, days?: number): string {
  if (period === "custom") return ` (${days ?? "custom"} days)`;
  return period ? ` (${period})` : "";
}

/** True when an older plan has a yearly price to switch to. */
export function hasYearlyPrice(plan: { price_yearly_inr?: number | string | null }): boolean {
  return plan.price_yearly_inr !== null && plan.price_yearly_inr !== undefined && Number(plan.price_yearly_inr) > 0;
}

/** How many of the plan's own periods a year holds (12 for a monthly plan). */
export function periodsInYear(durationDays: number): number {
  return Math.max(1, Math.round(YEAR_DAYS / Math.max(1, durationDays)));
}

/** Credits a yearly purchase of an older plan includes: the plan's credits for every period in the year. */
export function yearlyCredits(plan: { credits_included: number; duration_days: number }): number {
  return Math.round(Number(plan.credits_included || 0) * periodsInYear(plan.duration_days));
}

/** % a longer option saves against paying the plan's shortest option for the same time (whole %), or null. */
export function savingVsShortest(options: PlanOption[], o: PlanOption): number | null {
  const base = options[0];
  if (!base || base === o || !(base.priceInr > 0) || o.days <= base.days) return null;
  const sameTime = (base.priceInr / base.days) * o.days;
  const pct = Math.round((1 - o.priceInr / sameTime) * 100);
  return pct > 0 ? pct : null;
}

/** Every price of the plan multiplied by `factor` (a country's own price against the base price). */
export function scalePlanPrices<T extends PlanLike>(plan: T, factor: number): T {
  if (factor === 1) return plan;
  const access = plan.access && typeof plan.access === "object" ? (plan.access as Record<string, unknown>) : null;
  const billing = parsePlanBilling(plan);
  const scaled: T = {
    ...plan,
    price_inr: round2(Number(plan.price_inr) * factor),
    price_yearly_inr: hasYearlyPrice(plan) ? round2(Number(plan.price_yearly_inr) * factor) : plan.price_yearly_inr,
  };
  if (access && billing) {
    const periods = Object.fromEntries(Object.entries(billing.periods).map(([k, v]) => [k, round2(Number(v) * factor)]));
    const offers = Object.fromEntries(Object.entries(billing.offers).map(([k, v]) => [k, round2(Number(v) * factor)]));
    const discount = billing.discount?.type === "amount" ? { ...billing.discount, value: round2(billing.discount.value * factor) } : billing.discount;
    scaled.access = { ...access, billing: { periods, offers, discount, ...(billing.customDays ? { customDays: billing.customDays } : {}) } };
  }
  return scaled;
}

/** "AED 449 / month · AED 1,169 / 3 months" (prices after the discount). */
export function priceSummary(plan: PlanLike, fmt: (inr: number) => string): string {
  return planOptions(plan)
    .map((o) => `${fmt(o.priceInr)} / ${o.per}`)
    .join(" · ");
}
