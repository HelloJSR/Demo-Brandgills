// All amounts are stored in the database in INR (₹) — this is a display-only
// localization layer. Rates are static (not live-fetched) so money amounts
// never change on their own; update CURRENCIES if rates drift materially.
export interface CurrencyInfo {
  code: string;
  symbol: string;
  /** 1 INR = this many units of the currency. */
  perInr: number;
  locale: string;
}

export const CURRENCIES: Record<string, CurrencyInfo> = {
  IN: { code: "INR", symbol: "₹", perInr: 1, locale: "en-IN" },
  US: { code: "USD", symbol: "$", perInr: 0.012, locale: "en-US" },
  GB: { code: "GBP", symbol: "£", perInr: 0.0094, locale: "en-GB" },
  AE: { code: "AED", symbol: "AED ", perInr: 0.044, locale: "en-AE" },
  CA: { code: "CAD", symbol: "CA$", perInr: 0.0165, locale: "en-CA" },
  AU: { code: "AUD", symbol: "A$", perInr: 0.0184, locale: "en-AU" },
  SG: { code: "SGD", symbol: "S$", perInr: 0.0163, locale: "en-SG" },
};

const DEFAULT_COUNTRY = "IN";

export function currencyForCountry(country: string | null | undefined): CurrencyInfo {
  return CURRENCIES[(country || DEFAULT_COUNTRY).toUpperCase()] ?? CURRENCIES[DEFAULT_COUNTRY];
}

/** Format an amount that is stored in INR into the viewer's local currency. */
export function fmtCurrencyLocalized(amountInInr: number | null | undefined, country: string | null | undefined): string {
  const value = amountInInr ?? 0;
  const currency = currencyForCountry(country);
  const converted = value * currency.perInr;
  const decimals = currency.code === "INR" ? 0 : 2;
  const formatted = converted.toLocaleString(currency.locale, {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
  return `${currency.symbol}${formatted}`;
}

export const COUNTRY_OPTIONS: { code: string; label: string }[] = [
  { code: "IN", label: "India" },
  { code: "US", label: "United States" },
  { code: "GB", label: "United Kingdom" },
  { code: "AE", label: "United Arab Emirates" },
  { code: "CA", label: "Canada" },
  { code: "AU", label: "Australia" },
  { code: "SG", label: "Singapore" },
];
