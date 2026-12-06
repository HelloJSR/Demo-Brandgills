import { cache } from "react";
import { createAdminClient } from "@/lib/supabase/admin";
import { chargeCurrencyFor } from "@/lib/currency";
import type { CreditPackage } from "@brandgills/shared";
import { planOption, scalePlanPrices, type BillingPeriod, type PlanOption } from "@/lib/plan-billing";

// Prices per country (Admin → Credits & Commission → Country Pricing). A plan or
// credit pack can have its own price in a country's charge currency, or be hidden
// there. Everything else keeps the base (UAE) price, converted as before.
//
// The rest of the app works in INR, so a country's price is handed on as the INR
// amount that converts back to exactly what the admin typed.

export type PriceItemType = "membership" | "credits";

export interface CountryPriceRow {
  item_type: PriceItemType;
  item_id: string;
  country: string;
  amount: number | null;
  currency: string;
  hidden: boolean;
}

export interface CountryPrice {
  priceInr: number;
  /** The admin's own price in the charge currency; null when it is the converted base price. */
  local: number | null;
  hidden: boolean;
}

/** Every saved country price. Empty until migration 0081 has been run, so prices stay as they were. */
export const getCountryPriceRows = cache(async (): Promise<CountryPriceRow[]> => {
  const { data, error } = await createAdminClient().from("country_prices").select("item_type, item_id, country, amount, currency, hidden");
  if (error) return [];
  return ((data ?? []) as CountryPriceRow[]).map((r) => ({ ...r, amount: r.amount === null ? null : Number(r.amount) }));
});

export function priceFrom(rows: CountryPriceRow[], type: PriceItemType, id: string, baseInr: number, country: string | null | undefined): CountryPrice {
  const code = (country || "AE").toUpperCase();
  const row = rows.find((r) => r.item_type === type && r.item_id === id && r.country === code);
  if (!row) return { priceInr: baseInr, local: null, hidden: false };
  const charge = chargeCurrencyFor(code);
  // A price saved in another currency (the charge currency changed since) falls back to the base price.
  const own = row.amount !== null && row.currency === charge.code;
  return { priceInr: own ? (row.amount as number) / charge.perInr : baseInr, local: own ? row.amount : null, hidden: row.hidden };
}

export async function countryPrice(type: PriceItemType, id: string, baseInr: number, country: string | null | undefined): Promise<CountryPrice> {
  return priceFrom(await getCountryPriceRows(), type, id, baseInr, country);
}

/** A plan's price in this country for one way of buying it (lib/plan-billing.ts). */
export interface MembershipPrice extends CountryPrice {
  /** Price before the plan's discount, in this country. */
  listInr: number;
  /** The option bought, at this country's prices; null when the plan isn't sold for that period. */
  option: PlanOption | null;
}

type PlanPriceInput = { id: string; price_inr: number; duration_days: number; credits_included?: number | null; price_yearly_inr?: number | null; access?: unknown };

/**
 * A plan's price in this country, for a billing period (null = the plan's first
 * option). A country's own price for the plan scales every period's price and
 * the discount by the same factor, so savings are the same everywhere.
 */
export async function membershipPrice(plan: PlanPriceInput, country: string | null | undefined, period: BillingPeriod | null): Promise<MembershipPrice> {
  const base = priceFrom(await getCountryPriceRows(), "membership", plan.id, Number(plan.price_inr), country);
  const factor = countryFactor(base, plan);
  const option = planOption(scalePlanPrices(plan, factor), period);
  if (!option) return { priceInr: 0, local: null, hidden: base.hidden, listInr: 0, option: null };
  const baseInr = Number(plan.price_inr) * factor;
  // The admin's typed local price, carried over to this option in proportion.
  const local = base.local === null || !(baseInr > 0) ? null : Math.round(base.local * (option.priceInr / baseInr) * 100) / 100;
  return { priceInr: option.priceInr, local, hidden: base.hidden, listInr: option.listInr, option };
}

function countryFactor(price: CountryPrice, plan: { price_inr: number }): number {
  const base = Number(plan.price_inr);
  return base > 0 ? price.priceInr / base : 1;
}

/** Plans as a viewer in this country sees them, every price scaled. The plan they are on stays listed even if it is hidden there. */
export async function plansForCountry<T extends PlanPriceInput & { name: string }>(plans: T[], country: string | null | undefined, currentPlan?: string | null): Promise<T[]> {
  const rows = await getCountryPriceRows();
  return plans.flatMap((plan) => {
    const price = priceFrom(rows, "membership", plan.id, Number(plan.price_inr), country);
    if (price.hidden && plan.name !== currentPlan) return [];
    return [scalePlanPrices(plan, countryFactor(price, plan))];
  });
}

/** Credit packs as a viewer in this country sees them. */
export async function packagesForCountry<T extends CreditPackage & { listInr?: number }>(packages: T[], country: string | null | undefined): Promise<T[]> {
  const rows = await getCountryPriceRows();
  return packages.flatMap((pkg) => {
    const price = priceFrom(rows, "credits", pkg.id, Number(pkg.priceInr), country);
    if (price.hidden) return [];
    // A pack on offer keeps its discount in every country: the regular price moves with the price.
    const listInr = pkg.listInr && pkg.priceInr > 0 ? Math.round(pkg.listInr * (price.priceInr / pkg.priceInr) * 100) / 100 : undefined;
    return [{ ...pkg, priceInr: price.priceInr, listInr }];
  });
}
