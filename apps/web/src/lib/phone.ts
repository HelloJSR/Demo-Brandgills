import { COUNTRY_OPTIONS, DIAL_CODES } from "@/lib/currency";

// Mobile numbers in a form that shows the country's dial code up front. The member types
// the number without it; both sides (the form and the server action) run the same check,
// so a number that doesn't fit the country is caught with a message that says why.

/**
 * How many digits a mobile number has after the dial code (without the leading 0),
 * for every country the site offers. Countries not listed accept 6-14.
 */
const LOCAL_DIGITS: Record<string, [number, number]> = {
  AF: [9, 9], AL: [9, 9], DZ: [9, 9], AD: [6, 9], AO: [9, 9], AG: [10, 10], AR: [10, 11], AM: [8, 8],
  AW: [7, 7], AU: [9, 9], AT: [10, 13], AZ: [9, 9], BS: [10, 10], BH: [8, 8], BD: [10, 10], BB: [10, 10],
  BY: [9, 9], BE: [9, 9], BZ: [7, 7], BJ: [8, 10], BM: [10, 10], BT: [8, 8], BO: [8, 8], BA: [8, 9],
  BW: [8, 8], BR: [10, 11], BN: [7, 7], BG: [9, 9], BF: [8, 8], BI: [8, 8], CV: [7, 7], KH: [8, 9],
  CM: [9, 9], CA: [10, 10], KY: [10, 10], CF: [8, 8], TD: [8, 8], CL: [9, 9], CN: [11, 11], CO: [10, 10],
  KM: [7, 7], CG: [9, 9], CD: [9, 9], CR: [8, 8], CI: [10, 10], HR: [8, 9], CU: [8, 8], CW: [7, 8],
  CY: [8, 8], CZ: [9, 9], DK: [8, 8], DJ: [8, 8], DM: [10, 10], DO: [10, 10], EC: [9, 9], EG: [10, 10],
  SV: [8, 8], GQ: [9, 9], ER: [7, 7], EE: [7, 8], SZ: [8, 8], ET: [9, 9], FJ: [7, 7], FI: [7, 10],
  FR: [9, 9], PF: [8, 8], GA: [7, 8], GM: [7, 7], GE: [9, 9], DE: [10, 11], GH: [9, 9], GR: [10, 10],
  GD: [10, 10], GU: [10, 10], GT: [8, 8], GN: [9, 9], GW: [7, 9], GY: [7, 7], HT: [8, 8], HN: [8, 8],
  HK: [8, 8], HU: [9, 9], IS: [7, 7], IN: [10, 10], ID: [9, 12], IR: [10, 10], IQ: [10, 10], IE: [9, 9],
  IL: [9, 9], IT: [9, 10], JM: [10, 10], JP: [10, 10], JO: [9, 9], KZ: [10, 10], KE: [9, 9], KI: [8, 8],
  XK: [8, 9], KW: [8, 8], KG: [9, 9], LA: [10, 10], LV: [8, 8], LB: [7, 8], LS: [8, 8], LR: [7, 9],
  LY: [9, 9], LI: [7, 9], LT: [8, 8], LU: [9, 9], MO: [8, 8], MG: [9, 9], MW: [9, 9], MY: [9, 10],
  MV: [7, 7], ML: [8, 8], MT: [8, 8], MH: [7, 7], MR: [8, 8], MU: [8, 8], MX: [10, 10], FM: [7, 7],
  MD: [8, 8], MC: [8, 9], MN: [8, 8], ME: [8, 8], MA: [9, 9], MZ: [9, 9], MM: [8, 10], NA: [9, 9],
  NR: [7, 7], NP: [10, 10], NL: [9, 9], NC: [6, 6], NZ: [8, 10], NI: [8, 8], NE: [8, 8], NG: [10, 10],
  KP: [8, 10], MK: [8, 8], NO: [8, 8], OM: [8, 8], PK: [10, 10], PW: [7, 7], PS: [9, 9], PA: [8, 8],
  PG: [8, 8], PY: [9, 9], PE: [9, 9], PH: [10, 10], PL: [9, 9], PT: [9, 9], PR: [10, 10], QA: [8, 8],
  RO: [9, 9], RU: [10, 10], RW: [9, 9], KN: [10, 10], LC: [10, 10], VC: [10, 10], WS: [7, 7], SM: [8, 10],
  ST: [7, 7], SA: [9, 9], SN: [9, 9], RS: [8, 9], SC: [7, 7], SL: [8, 8], SG: [8, 8], SK: [9, 9],
  SI: [8, 8], SB: [7, 7], SO: [8, 9], ZA: [9, 9], KR: [9, 10], SS: [9, 9], ES: [9, 9], LK: [9, 9],
  SD: [9, 9], SR: [7, 7], SE: [9, 9], CH: [9, 9], SY: [9, 9], TW: [9, 9], TJ: [9, 9], TZ: [9, 9],
  TH: [9, 9], TL: [8, 8], TG: [8, 8], TO: [7, 7], TT: [10, 10], TN: [8, 8], TR: [10, 10], TM: [8, 8],
  TV: [6, 7], UG: [9, 9], UA: [9, 9], AE: [9, 9], GB: [10, 10], US: [10, 10], UY: [8, 8], UZ: [9, 9],
  VU: [7, 7], VA: [9, 10], VE: [10, 10], VN: [9, 9], YE: [9, 9], ZM: [9, 9], ZW: [9, 9],
};

/** [min, max] digits of a mobile number in this country, after the dial code. */
export const mobileDigits = (country: string): [number, number] => LOCAL_DIGITS[country] ?? [6, 14];

/** "10-digit number", "9-10 digit number" — for the field's placeholder. */
export function mobilePlaceholder(country: string): string {
  if (!LOCAL_DIGITS[country]) return "Mobile number";
  const [min, max] = LOCAL_DIGITS[country];
  return min === max ? `${max}-digit number` : `${min}-${max} digit number`;
}

/**
 * What the mobile field keeps while the member types: digits only, no leading 0,
 * the country's code dropped if pasted ("+81 90…", "0081 90…"), and never more
 * digits than the country's numbers have.
 */
export function limitMobile(country: string, value: string): string {
  let digits = value.replace(/\D/g, "");
  const dialDigits = dialOf(country).replace(/\D/g, "");
  const intl = value.trim().startsWith("+") ? digits : value.trim().startsWith("00") ? digits.slice(2) : null;
  if (intl !== null && dialDigits && intl.startsWith(dialDigits)) digits = intl.slice(dialDigits.length);
  return digits.replace(/^0+/, "").slice(0, mobileDigits(country)[1]);
}

/** The mobile placeholder for a dial code ("+91" → "10-digit number"); "Mobile number" when unknown. */
export function mobilePlaceholderForDial(dial: string): string {
  const country = Object.keys(DIAL_CODES).find((c) => DIAL_CODES[c] === dial);
  return country ? mobilePlaceholder(country) : "Mobile number";
}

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
