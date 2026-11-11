"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/auth/require-role";
import { logAdminAction } from "@/lib/admin/audit";
import { MIN_CHARGE_INR, chargeCurrencyFor, isSupportedCountry } from "@/lib/currency";
import { fromAdmin } from "@/lib/format";
import type { PriceItemType } from "@/lib/country-pricing";

export interface CountryPriceChange {
  type: PriceItemType;
  id: string;
  country: string;
  /** In the country's charge currency; null = use the converted base price. */
  amount: number | null;
  hidden: boolean;
}

export interface BasePriceChange {
  type: PriceItemType;
  id: string;
  /** The UAE price, in AED. */
  amount: number;
}

const MAX_AMOUNT = 9_999_999_999;
const TYPES: PriceItemType[] = ["membership", "credits"];
const TABLE: Record<PriceItemType, string> = { membership: "membership_plans", credits: "credit_packages" };

/** What is wrong with this price, in the admin's own words; null when it can be saved. */
function priceProblem(type: PriceItemType, amount: number, perInr: number): string | null {
  if (!Number.isFinite(amount) || amount < 0 || amount > MAX_AMOUNT) return "Enter a valid price.";
  if (amount === 0) return type === "credits" ? "A credit pack can't be free." : null;
  return amount / perInr < MIN_CHARGE_INR ? "One price is below the minimum a card can be charged." : null;
}

export async function saveCountryPrices(changes: CountryPriceChange[], base: BasePriceChange[]): Promise<{ error: string } | { success: string }> {
  const admin = await requireRole("admin");
  const supabase = await createClient();

  for (const c of changes) {
    if (!TYPES.includes(c.type) || !c.id || !isSupportedCountry(c.country)) return { error: "One of the prices couldn't be read. Refresh the page and try again." };
    if (c.amount !== null) {
      const problem = priceProblem(c.type, c.amount, chargeCurrencyFor(c.country).perInr);
      if (problem) return { error: problem };
    }
  }
  const aed = chargeCurrencyFor("AE");
  for (const b of base) {
    if (!TYPES.includes(b.type) || !b.id) return { error: "One of the prices couldn't be read. Refresh the page and try again." };
    const problem = priceProblem(b.type, b.amount, aed.perInr);
    if (problem) return { error: problem };
  }

  const clear = changes.filter((c) => c.amount === null && !c.hidden);
  for (const c of clear) {
    const { error } = await supabase.from("country_prices").delete().eq("item_type", c.type).eq("item_id", c.id).eq("country", c.country);
    if (error) return { error: missingTable(error.message) };
  }
  const keep = changes.filter((c) => c.amount !== null || c.hidden);
  if (keep.length) {
    const now = new Date().toISOString();
    const { error } = await supabase.from("country_prices").upsert(
      keep.map((c) => ({
        item_type: c.type,
        item_id: c.id,
        country: c.country,
        amount: c.amount === null ? null : Math.round(c.amount * 100) / 100,
        currency: chargeCurrencyFor(c.country).code,
        hidden: c.hidden,
        updated_by: admin.id,
        updated_at: now,
      })),
      { onConflict: "item_type,item_id,country" },
    );
    if (error) return { error: missingTable(error.message) };
  }
  for (const b of base) {
    const { error } = await supabase.from(TABLE[b.type]).update({ price_inr: fromAdmin(b.amount) }).eq("id", b.id);
    if (error) return { error: error.message };
  }

  await logAdminAction(admin.id, "pricing.country_prices", {
    entityType: "country_prices",
    metadata: { changes: changes.slice(0, 50), base: base.slice(0, 50) },
  });
  for (const path of ["/admin/pricing", "/admin/pricing/countries", "/admin/memberships", "/brand/wallet", "/creator/wallet", "/agency/wallet", "/brand/membership", "/creator/membership", "/agency/membership"]) revalidatePath(path);
  const count = changes.length + base.length;
  return { success: `${count} price${count === 1 ? "" : "s"} saved.` };
}

function missingTable(message: string): string {
  return /country_prices/.test(message) ? "Country pricing isn't ready yet (run migration 0081)." : message;
}
