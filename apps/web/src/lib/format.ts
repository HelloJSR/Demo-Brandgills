import { CURRENCIES, fmtCurrencyLocalized } from "./currency";

// There is deliberately no country-less money formatter here: user-facing
// amounts use fmtCurrencyLocalized(amount, profile.country) (or
// fmtForProfile for notifications), and admin screens use fmtAdmin below.

export function fmtNumber(n: number): string {
  if (n >= 1_000_000) return (n / 1_000_000).toFixed(1) + "M";
  if (n >= 1_000) return (n / 1_000).toFixed(1) + "K";
  return String(n);
}

export function fmtDate(d: string | Date): string {
  const dt = typeof d === "string" ? new Date(d) : d;
  if (isNaN(dt.getTime())) return String(d);
  return dt.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
}

export function fmtDateTime(d: string | Date): string {
  const dt = typeof d === "string" ? new Date(d) : d;
  if (isNaN(dt.getTime())) return String(d);
  return dt.toLocaleString("en-IN", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

export function fmtRelativeTime(d: string | Date): string {
  const dt = typeof d === "string" ? new Date(d) : d;
  const diffMs = Date.now() - dt.getTime();
  const mins = Math.floor(diffMs / 60_000);
  if (mins < 1) return "Just now";
  if (mins < 60) return `${mins} min${mins === 1 ? "" : "s"} ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? "" : "s"} ago`;
  const days = Math.floor(hours / 24);
  if (days === 1) return "Yesterday";
  if (days < 7) return `${days} days ago`;
  return fmtDate(dt);
}

export function initialsOf(name: string): string {
  return name
    .split(" ")
    .filter(Boolean)
    .map((s) => s[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
}

/** Cuts to a fixed word count (not a CSS line-clamp) so a description reads
 *  consistently short everywhere it's previewed, regardless of how long any
 *  individual word or line happens to be. */
export function truncateWords(text: string, maxWords: number): string {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length <= maxWords) return text;
  return `${words.slice(0, maxWords).join(" ")}…`;
}

export function countWords(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

/** A stable, human-readable contract/agreement number — derived from the
 *  collaboration id itself (not a stored counter), so it's identical
 *  wherever it's shown (Deliverables, Agreements) without a DB column. */
export function contractIdFor(collaborationId: string, createdAt: string): string {
  const year = new Date(createdAt).getFullYear();
  return `BG-${year}-${collaborationId.replace(/-/g, "").slice(0, 4).toUpperCase()}`;
}

/** Request-time clock for Server Components (keeps Date.now() out of render bodies). */
export function nowMs(): number {
  return Date.now();
}

/** Whole days until `iso`, or null when it's missing or already past. */
export function daysUntil(iso: string | null | undefined): number | null {
  if (!iso) return null;
  const ms = new Date(iso).getTime() - nowMs();
  return ms > 0 ? Math.ceil(ms / 86_400_000) : null;
}

// The Admin Portal works in AED. Amounts are still stored in INR (like the
// rest of the app), so admin screens convert on display and admin forms
// convert back to INR before saving.
const ADMIN_COUNTRY = "AE";

/** Formats a stored (INR) amount in the admin currency, e.g. "AED 1,234.00". */
export function fmtAdmin(inr: number | null | undefined): string {
  return fmtCurrencyLocalized(inr, ADMIN_COUNTRY);
}

/** Stored INR → admin currency number (for form default values / CSV). */
export function toAdmin(inr: number | null | undefined): number {
  return Math.round(Number(inr ?? 0) * CURRENCIES[ADMIN_COUNTRY].perInr * 100) / 100;
}

/** Admin-entered amount → INR for storage. */
export function fromAdmin(amount: number): number {
  return Math.round((amount / CURRENCIES[ADMIN_COUNTRY].perInr) * 100) / 100;
}

export const ADMIN_CURRENCY_CODE = CURRENCIES[ADMIN_COUNTRY].code;

/** Compact date range that never needs truncating: "21–22 Sep",
 *  "28 Sep – 3 Oct", "21 Sep 2026 – 5 Jan 2027"; the year is left out when
 *  both dates fall in the current year. A missing end gives "From 21 Sep",
 *  a missing start "Until 22 Sep", neither "TBD". */
export function fmtDateRange(from: string | Date | null | undefined, to: string | Date | null | undefined): string {
  const parse = (d: string | Date | null | undefined) => {
    if (!d) return null;
    const dt = typeof d === "string" ? new Date(/^\d{4}-\d{2}-\d{2}$/.test(d) ? `${d}T00:00:00` : d) : d;
    return isNaN(dt.getTime()) ? null : dt;
  };
  const a = parse(from);
  const b = parse(to);
  const thisYear = new Date().getFullYear();
  const month = (d: Date) => d.toLocaleDateString("en-IN", { month: "short" }).replace(/\.$/, "").slice(0, 3);
  const one = (d: Date, withYear: boolean) => `${d.getDate()} ${month(d)}${withYear ? ` ${d.getFullYear()}` : ""}`;
  if (!a && !b) return "TBD";
  if (a && !b) return `From ${one(a, a.getFullYear() !== thisYear)}`;
  if (!a && b) return `Until ${one(b, b.getFullYear() !== thisYear)}`;
  const s = a!;
  const e = b!;
  const showYear = s.getFullYear() !== thisYear || e.getFullYear() !== thisYear;
  if (s.getFullYear() === e.getFullYear()) {
    if (s.getMonth() === e.getMonth()) {
      return s.getDate() === e.getDate() ? one(s, showYear) : `${s.getDate()}–${e.getDate()} ${month(s)}${showYear ? ` ${s.getFullYear()}` : ""}`;
    }
    return `${one(s, false)} – ${one(e, showYear)}`;
  }
  return `${one(s, true)} – ${one(e, true)}`;
}
