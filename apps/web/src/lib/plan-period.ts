// How long a membership plan lasts, in words: Monthly (about 30 days),
// Quarterly (about 90), Yearly (about 365), or a custom number of days.

export type PlanPeriod = "monthly" | "quarterly" | "yearly" | "custom";

export const PLAN_PERIODS: { key: PlanPeriod; label: string }[] = [
  { key: "monthly", label: "Monthly" },
  { key: "quarterly", label: "Quarterly" },
  { key: "yearly", label: "Yearly" },
  { key: "custom", label: "Custom" },
];

export function planPeriod(days: number): PlanPeriod {
  if (days >= 28 && days <= 31) return "monthly";
  if (days >= 89 && days <= 92) return "quarterly";
  if (days >= 360 && days <= 366) return "yearly";
  return "custom";
}

/** What the price is "per": "month", "3 months", "year" or "45 days". */
export function perLabel(days: number): string {
  const p = planPeriod(days);
  return p === "monthly" ? "month" : p === "quarterly" ? "3 months" : p === "yearly" ? "year" : `${days} day${days === 1 ? "" : "s"}`;
}

/** "Monthly", "Quarterly", "Yearly" or "45 days". */
export function validityLabel(days: number): string {
  const p = planPeriod(days);
  return p === "custom" ? `${days} day${days === 1 ? "" : "s"}` : PLAN_PERIODS.find((x) => x.key === p)!.label;
}
