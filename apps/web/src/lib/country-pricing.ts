import { cache } from "react";
import { createAdminClient } from "@/lib/supabase/admin";
import { chargeCurrencyFor } from "@/lib/currency";
import type { CreditPackage } from "@brandgills/shared";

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

/**
 * A plan's price in this country, bought for its own validity or (yearly) at its
 * yearly price. A country's own price for the plan scales the yearly price by the
 * same factor, so the yearly saving is the same everywhere.
 */
export async function membershipPrice(plan: { id: string; price_inr: number; price_yearly_inr?: number | null }, country: string | null | undefined, yearly: boolean): Promise<CountryPrice> {
  return yearlyFrom(priceFrom(await getCountryPriceRows(), "membership", plan.id, Number(plan.price_inr), country), plan, yearly);
}

function yearlyFrom(price: CountryPrice, plan: { price_inr: number; price_yearly_inr?: number | null }, yearly: boolean): CountryPrice {
  if (!yearly) return price;
  const yearlyBase = Number(plan.price_yearly_inr ?? 0);
  const base = Number(plan.price_inr);
  const factor = base > 0 ? yearlyBase / base : 0;
  const round2 = (n: number) => Math.round(n * 100) / 100;
  if (base <= 0) return { priceInr: yearlyBase, local: null, hidden: price.hidden };
  return { priceInr: round2(price.priceInr * factor), local: price.local === null ? null : round2(price.local * factor), hidden: price.hidden };
}

/** Plans as a viewer in this country sees them. The plan they are on stays listed even if it is hidden there. */
export async function plansForCountry<T extends { id: string; name: string; price_inr: number; price_yearly_inr?: number | null }>(plans: T[], country: string | null | undefined, currentPlan?: string | null): Promise<T[]> {
  const rows = await getCountryPriceRows();
  return plans.flatMap((plan) => {
    const price = priceFrom(rows, "membership", plan.id, Number(plan.price_inr), country);
    if (price.hidden && plan.name !== currentPlan) return [];
    const yearly = plan.price_yearly_inr !== null && plan.price_yearly_inr !== undefined && Number(plan.price_yearly_inr) > 0 ? yearlyFrom(price, plan, true).priceInr : plan.price_yearly_inr;
    return [{ ...plan, price_inr: price.priceInr, price_yearly_inr: yearly }];
  });
}

/** Credit packs as a viewer in this country sees them. */
export async function packagesForCountry(packages: CreditPackage[], country: string | null | undefined): Promise<CreditPackage[]> {
  const rows = await getCountryPriceRows();
  return packages.flatMap((pkg) => {
    const price = priceFrom(rows, "credits", pkg.id, Number(pkg.priceInr), country);
    return price.hidden ? [] : [{ ...pkg, priceInr: price.priceInr }];
  });
}
