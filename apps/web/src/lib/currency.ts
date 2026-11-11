// All amounts are stored in the database in INR (₹) — this is a display-only
// localization layer. Rates are static (not live-fetched) so money amounts
// never change on their own; update the tables below if rates drift
// materially. Every user picks a country at signup, and that country's
// currency is used for everything they see and type.
export interface CurrencyInfo {
  code: string;
  symbol: string;
  /** 1 INR = this many units of the currency. */
  perInr: number;
  locale: string;
  /** Decimal places shown / accepted for this currency. */
  decimals: number;
}

// ISO country code | name | ISO currency | international dial code.
const COUNTRY_TABLE = `
AF|Afghanistan|AFN|+93
AL|Albania|ALL|+355
DZ|Algeria|DZD|+213
AD|Andorra|EUR|+376
AO|Angola|AOA|+244
AG|Antigua and Barbuda|XCD|+1
AR|Argentina|ARS|+54
AM|Armenia|AMD|+374
AW|Aruba|AWG|+297
AU|Australia|AUD|+61
AT|Austria|EUR|+43
AZ|Azerbaijan|AZN|+994
BS|Bahamas|BSD|+1
BH|Bahrain|BHD|+973
BD|Bangladesh|BDT|+880
BB|Barbados|BBD|+1
BY|Belarus|BYN|+375
BE|Belgium|EUR|+32
BZ|Belize|BZD|+501
BJ|Benin|XOF|+229
BM|Bermuda|BMD|+1
BT|Bhutan|BTN|+975
BO|Bolivia|BOB|+591
BA|Bosnia and Herzegovina|BAM|+387
BW|Botswana|BWP|+267
BR|Brazil|BRL|+55
BN|Brunei|BND|+673
BG|Bulgaria|EUR|+359
BF|Burkina Faso|XOF|+226
BI|Burundi|BIF|+257
CV|Cabo Verde|CVE|+238
KH|Cambodia|KHR|+855
CM|Cameroon|XAF|+237
CA|Canada|CAD|+1
KY|Cayman Islands|KYD|+1
CF|Central African Republic|XAF|+236
TD|Chad|XAF|+235
CL|Chile|CLP|+56
CN|China|CNY|+86
CO|Colombia|COP|+57
KM|Comoros|KMF|+269
CG|Congo|XAF|+242
CD|Congo (DRC)|CDF|+243
CR|Costa Rica|CRC|+506
CI|Côte d'Ivoire|XOF|+225
HR|Croatia|EUR|+385
CU|Cuba|CUP|+53
CW|Curaçao|ANG|+599
CY|Cyprus|EUR|+357
CZ|Czechia|CZK|+420
DK|Denmark|DKK|+45
DJ|Djibouti|DJF|+253
DM|Dominica|XCD|+1
DO|Dominican Republic|DOP|+1
EC|Ecuador|USD|+593
EG|Egypt|EGP|+20
SV|El Salvador|USD|+503
GQ|Equatorial Guinea|XAF|+240
ER|Eritrea|ERN|+291
EE|Estonia|EUR|+372
SZ|Eswatini|SZL|+268
ET|Ethiopia|ETB|+251
FJ|Fiji|FJD|+679
FI|Finland|EUR|+358
FR|France|EUR|+33
PF|French Polynesia|XPF|+689
GA|Gabon|XAF|+241
GM|Gambia|GMD|+220
GE|Georgia|GEL|+995
DE|Germany|EUR|+49
GH|Ghana|GHS|+233
GR|Greece|EUR|+30
GD|Grenada|XCD|+1
GU|Guam|USD|+1
GT|Guatemala|GTQ|+502
GN|Guinea|GNF|+224
GW|Guinea-Bissau|XOF|+245
GY|Guyana|GYD|+592
HT|Haiti|HTG|+509
HN|Honduras|HNL|+504
HK|Hong Kong|HKD|+852
HU|Hungary|HUF|+36
IS|Iceland|ISK|+354
IN|India|INR|+91
ID|Indonesia|IDR|+62
IR|Iran|IRR|+98
IQ|Iraq|IQD|+964
IE|Ireland|EUR|+353
IL|Israel|ILS|+972
IT|Italy|EUR|+39
JM|Jamaica|JMD|+1
JP|Japan|JPY|+81
JO|Jordan|JOD|+962
KZ|Kazakhstan|KZT|+7
KE|Kenya|KES|+254
KI|Kiribati|AUD|+686
XK|Kosovo|EUR|+383
KW|Kuwait|KWD|+965
KG|Kyrgyzstan|KGS|+996
LA|Laos|LAK|+856
LV|Latvia|EUR|+371
LB|Lebanon|LBP|+961
LS|Lesotho|LSL|+266
LR|Liberia|LRD|+231
LY|Libya|LYD|+218
LI|Liechtenstein|CHF|+423
LT|Lithuania|EUR|+370
LU|Luxembourg|EUR|+352
MO|Macao|MOP|+853
MG|Madagascar|MGA|+261
MW|Malawi|MWK|+265
MY|Malaysia|MYR|+60
MV|Maldives|MVR|+960
ML|Mali|XOF|+223
MT|Malta|EUR|+356
MH|Marshall Islands|USD|+692
MR|Mauritania|MRU|+222
MU|Mauritius|MUR|+230
MX|Mexico|MXN|+52
FM|Micronesia|USD|+691
MD|Moldova|MDL|+373
MC|Monaco|EUR|+377
MN|Mongolia|MNT|+976
ME|Montenegro|EUR|+382
MA|Morocco|MAD|+212
MZ|Mozambique|MZN|+258
MM|Myanmar|MMK|+95
NA|Namibia|NAD|+264
NR|Nauru|AUD|+674
NP|Nepal|NPR|+977
NL|Netherlands|EUR|+31
NC|New Caledonia|XPF|+687
NZ|New Zealand|NZD|+64
NI|Nicaragua|NIO|+505
NE|Niger|XOF|+227
NG|Nigeria|NGN|+234
KP|North Korea|KPW|+850
MK|North Macedonia|MKD|+389
NO|Norway|NOK|+47
OM|Oman|OMR|+968
PK|Pakistan|PKR|+92
PW|Palau|USD|+680
PS|Palestine|ILS|+970
PA|Panama|USD|+507
PG|Papua New Guinea|PGK|+675
PY|Paraguay|PYG|+595
PE|Peru|PEN|+51
PH|Philippines|PHP|+63
PL|Poland|PLN|+48
PT|Portugal|EUR|+351
PR|Puerto Rico|USD|+1
QA|Qatar|QAR|+974
RO|Romania|RON|+40
RU|Russia|RUB|+7
RW|Rwanda|RWF|+250
KN|Saint Kitts and Nevis|XCD|+1
LC|Saint Lucia|XCD|+1
VC|Saint Vincent and the Grenadines|XCD|+1
WS|Samoa|WST|+685
SM|San Marino|EUR|+378
ST|São Tomé and Príncipe|STN|+239
SA|Saudi Arabia|SAR|+966
SN|Senegal|XOF|+221
RS|Serbia|RSD|+381
SC|Seychelles|SCR|+248
SL|Sierra Leone|SLE|+232
SG|Singapore|SGD|+65
SK|Slovakia|EUR|+421
SI|Slovenia|EUR|+386
SB|Solomon Islands|SBD|+677
SO|Somalia|SOS|+252
ZA|South Africa|ZAR|+27
KR|South Korea|KRW|+82
SS|South Sudan|SSP|+211
ES|Spain|EUR|+34
LK|Sri Lanka|LKR|+94
SD|Sudan|SDG|+249
SR|Suriname|SRD|+597
SE|Sweden|SEK|+46
CH|Switzerland|CHF|+41
SY|Syria|SYP|+963
TW|Taiwan|TWD|+886
TJ|Tajikistan|TJS|+992
TZ|Tanzania|TZS|+255
TH|Thailand|THB|+66
TL|Timor-Leste|USD|+670
TG|Togo|XOF|+228
TO|Tonga|TOP|+676
TT|Trinidad and Tobago|TTD|+1
TN|Tunisia|TND|+216
TR|Türkiye|TRY|+90
TM|Turkmenistan|TMT|+993
TV|Tuvalu|AUD|+688
UG|Uganda|UGX|+256
UA|Ukraine|UAH|+380
AE|United Arab Emirates|AED|+971
GB|United Kingdom|GBP|+44
US|United States|USD|+1
UY|Uruguay|UYU|+598
UZ|Uzbekistan|UZS|+998
VU|Vanuatu|VUV|+678
VA|Vatican City|EUR|+39
VE|Venezuela|VES|+58
VN|Vietnam|VND|+84
YE|Yemen|YER|+967
ZM|Zambia|ZMW|+260
ZW|Zimbabwe|USD|+263
`;

// Approximate units per 1 USD (static; see note at the top).
const PER_USD: Record<string, number> = {
  AED: 3.6725, AFN: 70, ALL: 92, AMD: 390, ANG: 1.79, AOA: 915, ARS: 1150, AUD: 1.53, AWG: 1.79, AZN: 1.7,
  BAM: 1.7, BBD: 2, BDT: 122, BHD: 0.376, BIF: 2950, BMD: 1, BND: 1.3, BOB: 6.91, BRL: 5.5, BSD: 1,
  BTN: 83.33, BWP: 13.6, BYN: 3.27, BZD: 2, CAD: 1.37, CDF: 2870, CHF: 0.81, CLP: 940, CNY: 7.2, COP: 4100,
  CRC: 505, CUP: 24, CVE: 96, CZK: 21.5, DJF: 178, DKK: 6.5, DOP: 60, DZD: 132, EGP: 49, ERN: 15,
  ETB: 135, EUR: 0.87, FJD: 2.25, GBP: 0.75, GEL: 2.72, GHS: 10.5, GMD: 72, GNF: 8650, GTQ: 7.7, GYD: 209,
  HKD: 7.8, HNL: 26, HTG: 131, HUF: 345, IDR: 16300, ILS: 3.5, INR: 83.33, IQD: 1310, IRR: 42000, ISK: 125,
  JMD: 160, JOD: 0.709, JPY: 146, KES: 129, KGS: 87.5, KHR: 4000, KMF: 428, KPW: 900, KRW: 1380, KWD: 0.305,
  KYD: 0.83, KZT: 520, LAK: 21600, LBP: 89500, LKR: 300, LRD: 200, LSL: 17.8, LYD: 5.4, MAD: 9, MDL: 17,
  MGA: 4450, MKD: 53.5, MMK: 2100, MNT: 3580, MOP: 8.05, MRU: 40, MUR: 45, MVR: 15.4, MWK: 1735, MXN: 18.7,
  MYR: 4.2, MZN: 63.9, NAD: 17.8, NGN: 1530, NIO: 36.8, NOK: 10.1, NPR: 133.33, NZD: 1.68, OMR: 0.385, PEN: 3.55,
  PGK: 4.1, PHP: 57, PKR: 283, PLN: 3.7, PYG: 7900, QAR: 3.64, RON: 4.4, RSD: 102, RUB: 80, RWF: 1440,
  SAR: 3.75, SBD: 8.4, SCR: 14.5, SDG: 600, SEK: 9.6, SGD: 1.28, SLE: 22.7, SOS: 571, SRD: 37, SSP: 4500,
  STN: 21.5, SYP: 13000, SZL: 17.8, THB: 32.5, TJS: 9.7, TMT: 3.5, TND: 2.95, TOP: 2.37, TRY: 40, TTD: 6.78,
  TWD: 30, TZS: 2600, UAH: 41.5, UGX: 3600, USD: 1, UYU: 40, UZS: 12600, VES: 120, VND: 26000, VUV: 120,
  WST: 2.75, XAF: 571, XCD: 2.7, XOF: 571, XPF: 104, YER: 241, ZAR: 17.8, ZMW: 23.5,
};

// The original launch markets keep their exact rates + symbols, so amounts
// already shown to (and entered by) these users never shift.
const FIXED: Record<string, Pick<CurrencyInfo, "symbol" | "perInr" | "decimals">> = {
  IN: { symbol: "₹", perInr: 1, decimals: 0 },
  US: { symbol: "$", perInr: 0.012, decimals: 2 },
  GB: { symbol: "£", perInr: 0.0094, decimals: 2 },
  AE: { symbol: "AED ", perInr: 0.044, decimals: 2 },
  CA: { symbol: "$", perInr: 0.0165, decimals: 2 },
  AU: { symbol: "$", perInr: 0.0184, decimals: 2 },
  SG: { symbol: "$", perInr: 0.0163, decimals: 2 },
};

function symbolAndDecimals(code: string): { symbol: string; decimals: number } {
  try {
    // The currency's own short symbol ("$" for AUD / CAD / NZD …), not the disambiguated "A$" / "CA$".
    const nf = new Intl.NumberFormat("en", { style: "currency", currency: code, currencyDisplay: "narrowSymbol" });
    const sym = nf.formatToParts(0).find((p) => p.type === "currency")?.value ?? code;
    // Letter-only symbols (e.g. "KES") read better with a space after them.
    return { symbol: /^[A-Za-z]+$/.test(sym) ? `${sym} ` : sym, decimals: nf.resolvedOptions().maximumFractionDigits ?? 2 };
  } catch {
    return { symbol: `${code} `, decimals: 2 };
  }
}

const ROWS = COUNTRY_TABLE.trim()
  .split("\n")
  .map((line) => {
    const [code, label, currency, dial] = line.split("|");
    return { code, label, currency, dial };
  });

export const CURRENCIES: Record<string, CurrencyInfo> = Object.fromEntries(
  ROWS.map((r) => {
    const fixed = FIXED[r.code];
    const auto = symbolAndDecimals(r.currency);
    const info: CurrencyInfo = {
      code: r.currency,
      locale: `en-${r.code}`,
      symbol: fixed?.symbol ?? auto.symbol,
      perInr: fixed?.perInr ?? (PER_USD[r.currency] ?? 1) / PER_USD.INR,
      decimals: fixed?.decimals ?? auto.decimals,
    };
    return [r.code, info];
  }),
);

/** Every country, alphabetical — for the signup / settings dropdowns. */
export const COUNTRY_OPTIONS: { code: string; label: string }[] = ROWS.map(({ code, label }) => ({ code, label }));

/** International dialling prefix per country (registration mobile field). */
export const DIAL_CODES: Record<string, string> = Object.fromEntries(ROWS.map((r) => [r.code, r.dial]));

const DEFAULT_COUNTRY = "AE";

/**
 * Older accounts have no country saved. Their mobile number still carries the
 * dialling prefix of the country they signed up from, so use that rather than
 * falling back to the platform default.
 */
export function inferCountryFromMobile(mobile: string | null | undefined): string | null {
  const m = (mobile ?? "").replace(/[\s()-]/g, "");
  if (!m.startsWith("+")) return null;
  // Several countries share one prefix; these are the ones people mean.
  const SHARED_PREFIX: Record<string, string> = { "+1": "US", "+7": "RU", "+44": "GB", "+61": "AU", "+47": "NO", "+358": "FI" };
  let best: { code: string; len: number } | null = null;
  for (const [code, dial] of Object.entries(DIAL_CODES)) {
    if (!m.startsWith(dial)) continue;
    if (!best || dial.length > best.len || (dial.length === best.len && SHARED_PREFIX[dial] === code)) best = { code, len: dial.length };
  }
  return best?.code ?? null;
}

// Currencies we charge cards in through Stripe Checkout (two-decimal ones).
// Anyone else is charged in AED — BrandGills' own currency — and told so before they pay.
const CHARGE_CURRENCIES = new Set([
  "AED", "USD", "EUR", "GBP", "INR", "SAR", "QAR", "SGD", "AUD", "CAD", "NZD", "HKD", "CHF", "MYR", "THB", "ZAR",
  "PKR", "LKR", "BDT", "NPR", "EGP", "TRY", "NGN", "KES", "PHP", "SEK", "NOK", "DKK", "PLN", "MXN", "BRL",
]);

/** What a user's card is actually charged in: their own currency when we can charge it, otherwise AED. */
export function chargeCurrencyFor(country: string | null | undefined): CurrencyInfo {
  const own = currencyForCountry(country);
  // Rupees are shown without paise, but Stripe takes them with two decimals like the others.
  return CHARGE_CURRENCIES.has(own.code) && (own.decimals === 2 || own.code === "INR") ? own : CURRENCIES.AE;
}

/** Stripe won't take less than about USD 0.50 in any currency. */
export const MIN_CHARGE_INR = 60;

export function currencyForCountry(country: string | null | undefined): CurrencyInfo {
  return CURRENCIES[(country || DEFAULT_COUNTRY).toUpperCase()] ?? CURRENCIES[DEFAULT_COUNTRY];
}

/** Format an amount that is stored in INR into the viewer's local currency. */
export function fmtCurrencyLocalized(amountInInr: number | null | undefined, country: string | null | undefined): string {
  const value = amountInInr ?? 0;
  const currency = currencyForCountry(country);
  const converted = value * currency.perInr;
  let formatted: string;
  try {
    formatted = converted.toLocaleString(currency.locale, {
      minimumFractionDigits: currency.decimals,
      maximumFractionDigits: currency.decimals,
    });
  } catch {
    formatted = converted.toFixed(currency.decimals);
  }
  return `${currency.symbol}${formatted}`;
}

export function isSupportedCountry(code: string | null | undefined): code is string {
  return !!code && Object.prototype.hasOwnProperty.call(CURRENCIES, code.toUpperCase());
}

/** Stored INR → a number in the viewer's currency (for input defaults / max). */
export function inrToLocal(amountInInr: number | null | undefined, country: string | null | undefined): number {
  const currency = currencyForCountry(country);
  const factor = 10 ** currency.decimals;
  return Math.round(Number(amountInInr ?? 0) * currency.perInr * factor) / factor;
}

/** An amount the user typed in their own currency → INR for storage. */
export function localToInr(amount: number, country: string | null | undefined): number {
  return Math.round((amount / currencyForCountry(country).perInr) * 100) / 100;
}
