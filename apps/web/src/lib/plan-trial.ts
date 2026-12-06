// A membership plan's trial (Admin → Membership Plans → Trial). Client-safe.
// Stored in membership_plans.access under "plan_trial"; plans saved before it
// existed fall back to their trial_days column (migration 0095).
//
//   enabled      the trial is offered
//   mode         "days" (N days from the start) or "date" (until a fixed date)
//   type         "free" or "paid" (priceInr, charged when the trial starts)
//   card         the member saves a card when starting the trial
//   autoConvert  with a card: the full plan is charged when the trial ends
//   features     screens / actions switched off during the trial
//   limits       caps during the trial ("up to 2 campaigns"), replacing the plan's
//
// One trial per account (any plan) and access ends with the trial unless it converts.

import { FEATURE_KEYS, PLAN_LIMITS } from "@brandgills/shared";

export interface PlanTrial {
  enabled: boolean;
  mode: "days" | "date";
  days: number;
  /** YYYY-MM-DD; the trial ends at the end of that day (UTC). */
  endDate: string | null;
  type: "free" | "paid";
  priceInr: number;
  card: boolean;
  autoConvert: boolean;
  /** Feature key → switched off during the trial. */
  off: string[];
  limits: Record<string, number>;
}

export const NO_TRIAL: PlanTrial = { enabled: false, mode: "days", days: 7, endDate: null, type: "free", priceInr: 0, card: false, autoConvert: false, off: [], limits: {} };

const DAY = 86_400_000;
const isDate = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`));

export function parsePlanTrial(plan: { access?: unknown; trial_days?: number | null } | null | undefined): PlanTrial {
  const raw = plan?.access && typeof plan.access === "object" ? (plan.access as Record<string, unknown>).plan_trial : null;
  if (!raw || typeof raw !== "object") {
    const days = Math.round(Number(plan?.trial_days) || 0);
    return days > 0 ? { ...NO_TRIAL, enabled: true, days: Math.min(365, days) } : NO_TRIAL;
  }
  const o = raw as Record<string, unknown>;
  const days = Math.round(Number(o.days));
  const price = Math.round(Number(o.priceInr) * 100) / 100;
  const card = o.card === true;
  const limits: Record<string, number> = {};
  if (o.limits && typeof o.limits === "object")
    for (const [k, v] of Object.entries(o.limits as Record<string, unknown>)) {
      const n = Math.round(Number(v));
      if (k in PLAN_LIMITS && Number.isFinite(n) && n >= 1) limits[k] = Math.min(1_000_000, n);
    }
  return {
    enabled: o.enabled === true,
    mode: o.mode === "date" ? "date" : "days",
    days: Number.isFinite(days) && days >= 1 ? Math.min(365, days) : 7,
    endDate: isDate(o.endDate) ? o.endDate : null,
    type: o.type === "paid" && price > 0 ? "paid" : "free",
    priceInr: price > 0 ? price : 0,
    card,
    autoConvert: card && o.autoConvert === true,
    off: Array.isArray(o.off) ? (o.off as unknown[]).filter((k): k is string => typeof k === "string" && FEATURE_KEYS.includes(k)) : [],
    limits,
  };
}

/** When a trial started now ends; null when it can't be started (switched off, or its end date has passed). */
export function trialEnd(t: PlanTrial, now: number): Date | null {
  if (!t.enabled) return null;
  if (t.mode === "date") {
    if (!t.endDate) return null;
    const end = Date.parse(`${t.endDate}T23:59:59Z`);
    return end - now >= DAY / 24 ? new Date(end) : null;
  }
  return new Date(now + t.days * DAY);
}

/** Does starting this trial go through Stripe (to pay for it or to save a card)? */
export const trialNeedsCheckout = (t: PlanTrial) => t.type === "paid" || t.card;

/** "7-day free trial", "Free trial until 31 Dec", "7-day trial · ₹99". `money` formats the trial price. */
export function trialLabel(t: PlanTrial, money: (inr: number) => string, now: number): string {
  const end = trialEnd(t, now);
  const length = t.mode === "date" && end ? `until ${end.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" })}` : `${t.days}-day`;
  if (t.type === "paid") return t.mode === "date" ? `Trial ${length} · ${money(t.priceInr)}` : `${length} trial · ${money(t.priceInr)}`;
  return t.mode === "date" ? `Free trial ${length}` : `${length} free trial`;
}

/** What a member gets told before starting: card, auto-billing and what happens at the end. */
export function trialTerms(t: PlanTrial, planPrice: string): string {
  const parts: string[] = [];
  if (t.card && t.autoConvert) parts.push(`Your card is saved and ${planPrice} is charged when the trial ends, unless you turn auto-billing off before then.`);
  else if (t.card) parts.push("Your card is saved for later. Nothing more is charged automatically.");
  if (!t.autoConvert) parts.push("Access ends when the trial ends; buy the plan to keep it.");
  parts.push("One trial per account.");
  return parts.join(" ");
}

/** What a trial subscription remembers about its card and conversion (membership_subscriptions.trial_billing, migration 0100). */
export interface TrialBilling {
  customer: string;
  paymentMethod: string;
  autoConvert: boolean;
  /** Set once the full plan was charged at the end of the trial. */
  convertedAt?: string;
  /** The last failed charge, if any. */
  failedAt?: string;
  error?: string;
  /** The member turned auto-billing off. */
  cancelledAt?: string;
  /** Stripe's card fingerprint, so the same card can't start a second trial on another account. */
  fingerprint?: string;
}

export function parseTrialBilling(raw: unknown): TrialBilling | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  if (typeof o.customer !== "string" || typeof o.paymentMethod !== "string") return null;
  const s = (v: unknown) => (typeof v === "string" ? v : undefined);
  return { customer: o.customer, paymentMethod: o.paymentMethod, autoConvert: o.autoConvert === true, convertedAt: s(o.convertedAt), failedAt: s(o.failedAt), error: s(o.error), cancelledAt: s(o.cancelledAt), fingerprint: s(o.fingerprint) };
}
