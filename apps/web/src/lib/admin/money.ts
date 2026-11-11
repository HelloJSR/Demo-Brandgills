import { getAdminLocation } from "@/lib/admin/location";
import { currencyForCountry, fmtCurrencyLocalized } from "@/lib/currency";
import type { IconName } from "@/components/icons/Icon";

// Money on the admin pages that follow the top-bar location: pick India and they
// show rupees, pick the UAE and they show dirhams. With no location picked they
// stay in AED. Amounts are still stored in INR, and admin forms (prices, targets,
// wallet changes) keep working in AED through lib/format, so a saved amount never
// depends on the location that happens to be picked.
const DEFAULT_COUNTRY = "AE";

export async function getAdminMoney() {
  const country = (await getAdminLocation())?.country || DEFAULT_COUNTRY;
  const currency = currencyForCountry(country);
  return {
    /** A stored (INR) amount in the picked currency, e.g. "₹1,234". */
    fmtAdmin: (inr: number | null | undefined) => fmtCurrencyLocalized(inr, country),
    /** Stored INR → the picked currency, as a number (for charts and CSV). */
    toAdmin: (inr: number | null | undefined) => Math.round(Number(inr ?? 0) * currency.perInr * 100) / 100,
    /** An amount typed into a list filter → stored INR. */
    fromAdmin: (amount: number) => Math.round((amount / currency.perInr) * 100) / 100,
    ADMIN_CURRENCY_CODE: currency.code,
    /** The icon for a money card: the dirham sign only when the money is in dirhams. */
    moneyIcon: (currency.code === "AED" ? "dirham" : "wallet") as IconName,
  };
}
