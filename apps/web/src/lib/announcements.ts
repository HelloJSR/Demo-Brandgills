import type { Announcement } from "@brandgills/shared";

// Announcement dates/times are entered and shown in UAE time (the platform's
// home market, and what the admin works in — see the AED admin currency).
// Using one fixed zone keeps server and browser renders identical, and the
// UAE has no daylight saving so the offset is constant.
export const ANNOUNCEMENT_TZ = "Asia/Dubai";
export const ANNOUNCEMENT_TZ_OFFSET = "+04:00";
export const ANNOUNCEMENT_TZ_LABEL = "UAE time";

/** "2026-10-12" + "18:30" (UAE) → ISO timestamp. Null if the date is missing/invalid. */
export function uaeToIso(date: string, time?: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const t = time && /^\d{2}:\d{2}$/.test(time) ? time : "00:00";
  const d = new Date(`${date}T${t}:00${ANNOUNCEMENT_TZ_OFFSET}`);
  return isNaN(d.getTime()) ? null : d.toISOString();
}

/** ISO timestamp → { date: "YYYY-MM-DD", time: "HH:mm" } in UAE time, for form defaults. */
export function isoToUae(iso: string | null | undefined): { date: string; time: string } {
  if (!iso) return { date: "", time: "" };
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: ANNOUNCEMENT_TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(new Date(iso));
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  const hour = get("hour") === "24" ? "00" : get("hour");
  return { date: `${get("year")}-${get("month")}-${get("day")}`, time: `${hour}:${get("minute")}` };
}

const dayFmt = new Intl.DateTimeFormat("en-GB", { timeZone: ANNOUNCEMENT_TZ, weekday: "short", day: "numeric", month: "short", year: "numeric" });
const shortDayFmt = new Intl.DateTimeFormat("en-GB", { timeZone: ANNOUNCEMENT_TZ, day: "numeric", month: "short" });
const timeFmt = new Intl.DateTimeFormat("en-US", { timeZone: ANNOUNCEMENT_TZ, hour: "numeric", minute: "2-digit" });

/** Human "when" line for an announcement's schedule, or null when it has none. */
export function fmtAnnouncementWhen(a: Pick<Announcement, "schedule_mode" | "event_starts_at" | "event_ends_at">): string | null {
  if (a.schedule_mode === "none" || !a.event_starts_at) return null;
  const start = new Date(a.event_starts_at);
  const end = a.event_ends_at ? new Date(a.event_ends_at) : null;
  if (a.schedule_mode === "single") {
    return `${dayFmt.format(start)} · ${timeFmt.format(start)}${end ? ` – ${timeFmt.format(end)}` : ""}`;
  }
  if (!end) return `From ${dayFmt.format(start)}, ${timeFmt.format(start)}`;
  return `${shortDayFmt.format(start)}, ${timeFmt.format(start)} → ${dayFmt.format(end)}, ${timeFmt.format(end)}`;
}

/** Calendar-style date chip ("12" / "OCT") for the start of the schedule. */
export function announcementDateChip(a: Pick<Announcement, "schedule_mode" | "event_starts_at">): { day: string; month: string } | null {
  if (a.schedule_mode === "none" || !a.event_starts_at) return null;
  const d = new Date(a.event_starts_at);
  return {
    day: new Intl.DateTimeFormat("en-GB", { timeZone: ANNOUNCEMENT_TZ, day: "numeric" }).format(d),
    month: new Intl.DateTimeFormat("en-GB", { timeZone: ANNOUNCEMENT_TZ, month: "short" }).format(d).toUpperCase(),
  };
}

export type AnnouncementStatus = "live" | "scheduled" | "ended" | "hidden";

export function announcementStatus(a: Pick<Announcement, "active" | "starts_at" | "ends_at">, now: number): AnnouncementStatus {
  if (!a.active) return "hidden";
  if (new Date(a.starts_at).getTime() > now) return "scheduled";
  if (a.ends_at && new Date(a.ends_at).getTime() <= now) return "ended";
  return "live";
}
