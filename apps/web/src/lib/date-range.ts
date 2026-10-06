// Date-range presets for report filters (components/ui/DateRangeFilter.tsx).
// Shared by the client (labels) and the server (turning a choice into ISO bounds).

export const DATE_RANGES = [
  { key: "all", label: "All time" },
  { key: "today", label: "Today" },
  { key: "yesterday", label: "Yesterday" },
  { key: "last7", label: "Last 7 days" },
  { key: "week", label: "Current week" },
  { key: "lastmonth", label: "Last month" },
  { key: "month", label: "Current month" },
  { key: "custom", label: "Custom range" },
] as const;

export type DateRangeKey = (typeof DATE_RANGES)[number]["key"];

export interface DateBounds {
  /** Inclusive start, ISO — null = no lower bound. */
  fromIso: string | null;
  /** Exclusive end, ISO — null = no upper bound. */
  toIso: string | null;
}

export function parseRangeKey(raw: string | undefined): DateRangeKey {
  return (DATE_RANGES.some((r) => r.key === raw) ? raw : "all") as DateRangeKey;
}

const DAY = 86_400_000;
const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());

/** Turn a preset (or a custom yyyy-mm-dd from / to) into query bounds, relative to `now`. */
export function rangeBounds(key: DateRangeKey, now: Date, from?: string, to?: string): DateBounds {
  const today = startOfDay(now);
  const iso = (d: Date) => d.toISOString();
  switch (key) {
    case "today":
      return { fromIso: iso(today), toIso: iso(new Date(today.getTime() + DAY)) };
    case "yesterday":
      return { fromIso: iso(new Date(today.getTime() - DAY)), toIso: iso(today) };
    case "last7":
      return { fromIso: iso(new Date(today.getTime() - 6 * DAY)), toIso: iso(new Date(today.getTime() + DAY)) };
    case "week": {
      // Weeks start on Monday.
      const monday = new Date(today.getTime() - ((today.getDay() + 6) % 7) * DAY);
      return { fromIso: iso(monday), toIso: iso(new Date(today.getTime() + DAY)) };
    }
    case "month":
      return { fromIso: iso(new Date(today.getFullYear(), today.getMonth(), 1)), toIso: iso(new Date(today.getTime() + DAY)) };
    case "lastmonth":
      return { fromIso: iso(new Date(today.getFullYear(), today.getMonth() - 1, 1)), toIso: iso(new Date(today.getFullYear(), today.getMonth(), 1)) };
    case "custom": {
      const f = from && /^\d{4}-\d{2}-\d{2}$/.test(from) ? new Date(`${from}T00:00:00`) : null;
      const t = to && /^\d{4}-\d{2}-\d{2}$/.test(to) ? new Date(new Date(`${to}T00:00:00`).getTime() + DAY) : null;
      return { fromIso: f ? iso(f) : null, toIso: t ? iso(t) : null };
    }
    default:
      return { fromIso: null, toIso: null };
  }
}
