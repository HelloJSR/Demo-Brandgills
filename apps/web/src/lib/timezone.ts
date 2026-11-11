// Times printed on documents use the reader's own clock: the browser's time zone when the
// PDF is made in the browser, else the time zone of the country on their profile.

/** The registered company printed on every BrandGills document (Admin → Settings → Billing overrides it where read). */
export const COMPANY_NAME = "BrandGills Ventures F.Z.E.";
export const SITE_NAME = "brandgills.ai";

const COUNTRY_ZONES: Record<string, string> = {
  AE: "Asia/Dubai",
  IN: "Asia/Kolkata",
  SA: "Asia/Riyadh",
  QA: "Asia/Qatar",
  KW: "Asia/Kuwait",
  BH: "Asia/Bahrain",
  OM: "Asia/Muscat",
  PK: "Asia/Karachi",
  BD: "Asia/Dhaka",
  LK: "Asia/Colombo",
  NP: "Asia/Kathmandu",
  EG: "Africa/Cairo",
  GB: "Europe/London",
  IE: "Europe/Dublin",
  FR: "Europe/Paris",
  DE: "Europe/Berlin",
  ES: "Europe/Madrid",
  IT: "Europe/Rome",
  NL: "Europe/Amsterdam",
  TR: "Europe/Istanbul",
  US: "America/New_York",
  CA: "America/Toronto",
  AU: "Australia/Sydney",
  NZ: "Pacific/Auckland",
  SG: "Asia/Singapore",
  MY: "Asia/Kuala_Lumpur",
  ID: "Asia/Jakarta",
  PH: "Asia/Manila",
  TH: "Asia/Bangkok",
  JP: "Asia/Tokyo",
  CN: "Asia/Shanghai",
  HK: "Asia/Hong_Kong",
  ZA: "Africa/Johannesburg",
  NG: "Africa/Lagos",
  KE: "Africa/Nairobi",
};

export function timeZoneForCountry(country: string | null | undefined): string | undefined {
  return country ? COUNTRY_ZONES[country.toUpperCase()] : undefined;
}

/** "6 Nov 2026, 13:20 GST": in `timeZone` when given, else the device's own. */
export function fmtStamp(date: Date = new Date(), timeZone?: string): string {
  try {
    return date.toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone, timeZoneName: "short" });
  } catch {
    return date.toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZoneName: "short" });
  }
}

/** A same-site image (e.g. /brand/logo-dark-text.png) as a data URL, for PDFs made in the browser. */
export async function imageDataUrl(path: string): Promise<string | null> {
  try {
    const res = await fetch(path);
    if (!res.ok) return null;
    const blob = await res.blob();
    return await new Promise<string | null>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}
