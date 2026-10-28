import { COUNTRY_OPTIONS, DIAL_CODES } from "@/lib/currency";

// Mobile numbers in a form that shows the country's dial code up front. The member types
// the number without it; both sides (the form and the server action) run the same check,
// so a number that doesn't fit the country is caught with a message that says why.

/** How many digits follow the dial code (after any leading 0). Countries not listed accept 6-14. */
const LOCAL_DIGITS: Record<string, [number, number]> = {
  AE: [9, 9], SA: [9, 9], QA: [8, 8], KW: [8, 8], OM: [8, 8], BH: [8, 8],
  IN: [10, 10], PK: [10, 10], BD: [10, 10], LK: [9, 9], NP: [10, 10],
  US: [10, 10], CA: [10, 10], GB: [10, 10], AU: [9, 9], NZ: [8, 10],
  SG: [8, 8], MY: [9, 10], ZA: [9, 9], DE: [10, 11], FR: [9, 9],
  EG: [10, 10], TR: [10, 10], NG: [10, 10], KE: [9, 9], PH: [10, 10], ID: [9, 12],
};

const countryLabel = (code: string) => COUNTRY_OPTIONS.find((c) => c.code === code)?.label ?? code;

/** The dial code ("+971") of a country, or "" when unknown. */
export const dialOf = (country: string): string => DIAL_CODES[country] ?? "";

function expectedText(country: string): string {
  const r = LOCAL_DIGITS[country];
  if (!r) return "";
  return r[0] === r[1] ? `${r[0]} digits` : `${r[0]}-${r[1]} digits`;
}

export type PhoneCheck = { ok: true; /** "+971 501234567" */ full: string } | { ok: false; error: string };

/**
 * Checks a number against the country picked. `input` is what the member typed:
 * the local number ("50 123 4567", "050 123 4567") or the whole thing with the
 * code ("+971 50 123 4567"). A code of another country, or a wrong length, is an error.
 */
export function checkMobile(country: string, input: string): PhoneCheck {
  const dial = dialOf(country);
  const raw = input.trim();
  if (!raw) return { ok: false, error: "Enter the mobile number." };
  if (/[^\d\s()+.-]/.test(raw)) return { ok: false, error: "Use digits only in a phone number." };
  let digits = raw.replace(/\D/g, "");
  const dialDigits = dial.replace(/\D/g, "");

  if (raw.startsWith("+") || raw.startsWith("00")) {
    const intl = raw.startsWith("00") ? digits.slice(2) : digits;
    if (dialDigits && !intl.startsWith(dialDigits)) {
      const other = COUNTRY_OPTIONS.filter((c) => DIAL_CODES[c.code] && intl.startsWith(DIAL_CODES[c.code].replace(/\D/g, ""))).sort((a, b) => DIAL_CODES[b.code].length - DIAL_CODES[a.code].length)[0];
      return {
        ok: false,
        error: `This number starts with ${other ? `${DIAL_CODES[other.code]} (${other.label})` : "another country's code"}, but the country is ${countryLabel(country)} (${dial}). Change the country or enter a ${countryLabel(country)} number.`,
      };
    }
    digits = intl.slice(dialDigits.length);
  } else if (dialDigits && digits.startsWith(dialDigits) && LOCAL_DIGITS[country] && digits.length - dialDigits.length === LOCAL_DIGITS[country][0]) {
    // "971501234567" typed without the plus.
    digits = digits.slice(dialDigits.length);
  }
  digits = digits.replace(/^0+/, "");

  const range = LOCAL_DIGITS[country] ?? [6, 14];
  if (digits.length < range[0] || digits.length > range[1]) {
    const want = expectedText(country);
    return { ok: false, error: want ? `A ${countryLabel(country)} mobile number has ${want} after ${dial}. This one has ${digits.length}.` : "Enter a full mobile number." };
  }
  return { ok: true, full: `${dial} ${digits}`.trim() };
}
