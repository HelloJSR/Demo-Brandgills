import { WEEKDAYS, type CampaignSchedule, type CampaignScheduleMode, type VisitSlot, type Weekday } from "@brandgills/shared";

// Campaign dates (one day / chosen dates / every week) and on-site visit hours:
// reading them back from campaigns.eligibility, checking what the brand sent,
// and the plain-English lines creators see. No server or browser APIs, so the
// form, the server action and the chat popup all share it.

export const SCHEDULE_MODES: { value: CampaignScheduleMode; label: string; sub: string }[] = [
  { value: "single", label: "One day", sub: "Runs on the start date only: a launch, an event, one shoot day" },
  { value: "dates", label: "Selected dates", sub: "Pick the exact days between the start and end date" },
  { value: "weekly", label: "Every week", sub: "The same days every week, from the start date to the end date" },
];

export const MAX_SCHEDULE_DATES = 31;
export const MAX_VISIT_SLOTS = 4;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

const isWeekday = (d: unknown): d is Weekday => typeof d === "string" && (WEEKDAYS as readonly string[]).includes(d);
const sortDays = (days: Weekday[]) => Array.from(new Set(days)).sort((a, b) => WEEKDAYS.indexOf(a) - WEEKDAYS.indexOf(b));

/** A saved schedule, cleaned up (the column is plain JSON). */
export function readSchedule(raw: unknown): CampaignSchedule | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as { mode?: unknown; dates?: unknown; weekdays?: unknown };
  if (r.mode === "single") return { mode: "single" };
  if (r.mode === "dates") {
    const dates = Array.isArray(r.dates) ? r.dates.filter((d): d is string => typeof d === "string" && DATE_RE.test(d)) : [];
    return dates.length ? { mode: "dates", dates: Array.from(new Set(dates)).sort() } : null;
  }
  if (r.mode === "weekly") {
    const weekdays = Array.isArray(r.weekdays) ? sortDays(r.weekdays.filter(isWeekday)) : [];
    return weekdays.length ? { mode: "weekly", weekdays } : null;
  }
  return null;
}

/** Saved visit hours, cleaned up. */
export function readVisitSlots(raw: unknown): VisitSlot[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((s): s is { days?: unknown; from?: unknown; to?: unknown } => !!s && typeof s === "object")
    .map((s) => ({ days: Array.isArray(s.days) ? sortDays(s.days.filter(isWeekday)) : [], from: String(s.from ?? ""), to: String(s.to ?? "") }))
    .filter((s) => TIME_RE.test(s.from) && TIME_RE.test(s.to) && s.from < s.to);
}

/** "12:00" → "12 pm", "09:30" → "9:30 am". */
export function fmtTime12(t: string): string {
  const [h, m] = t.split(":").map(Number);
  if (Number.isNaN(h)) return t;
  return `${((h + 11) % 12) + 1}${m ? `:${String(m).padStart(2, "0")}` : ""} ${h < 12 ? "am" : "pm"}`;
}

/** Mon, Tue, Wed, Thu → "Mon to Thu"; Mon, Wed, Thu, Fri, Sun → "Mon, Wed to Fri, Sun"; all seven → "Every day". */
export function fmtDays(days: Weekday[]): string {
  const idx = sortDays(days).map((d) => WEEKDAYS.indexOf(d));
  if (idx.length === 7) return "Every day";
  const runs: number[][] = [];
  for (const i of idx) {
    const last = runs[runs.length - 1];
    if (last && i === last[last.length - 1] + 1) last.push(i);
    else runs.push([i]);
  }
  return runs
    .map((r) => (r.length >= 3 ? `${WEEKDAYS[r[0]]} to ${WEEKDAYS[r[r.length - 1]]}` : r.map((i) => WEEKDAYS[i]).join(", ")))
    .join(", ");
}

function fmtDay(iso: string, withYear = true): string {
  const d = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-IN", { day: "2-digit", month: "short", ...(withYear ? { year: "numeric" } : {}) });
}

/** One line for the campaign dates, e.g. "Every week on Mon to Thu · 10 Nov 2026 to 6 Dec 2026". */
export function scheduleLine(schedule: CampaignSchedule | null, startDate: string | null, deadline: string | null): string | null {
  if (!schedule) return null;
  if (schedule.mode === "single") return startDate ? `One day · ${fmtDay(startDate)}` : "One day";
  if (schedule.mode === "dates") {
    const dates = schedule.dates ?? [];
    return `${dates.length} selected date${dates.length === 1 ? "" : "s"} · ${dates.map((d, i) => fmtDay(d, i === dates.length - 1)).join(", ")}`;
  }
  // No end date: it runs every week until the brand closes the campaign.
  const range = startDate && deadline ? ` · ${fmtDay(startDate)} to ${fmtDay(deadline)}` : startDate ? ` · from ${fmtDay(startDate)}, no end date` : "";
  return `Every week on ${fmtDays(schedule.weekdays ?? [])}${range}`;
}

/** Short label for small spaces: "One day", "3 dates", "Weekly". */
export function scheduleShort(schedule: CampaignSchedule | null): string | null {
  if (!schedule) return null;
  if (schedule.mode === "single") return "One day";
  if (schedule.mode === "dates") return `${schedule.dates?.length ?? 0} selected dates`;
  return `Weekly · ${fmtDays(schedule.weekdays ?? [])}`;
}

/** The visit hours, one line each: "Mon to Thu · 12 pm – 7 pm" (weekly) or "On the campaign day · 12 pm – 7 pm". */
export function visitLines(slots: VisitSlot[], schedule: CampaignSchedule | null): string[] {
  const weekly = schedule?.mode === "weekly";
  const dayWord = schedule?.mode === "dates" ? "On each selected date" : schedule?.mode === "single" ? "On the campaign day" : "Any day";
  return slots.map((s) => `${weekly && s.days.length ? fmtDays(s.days) : dayWord} · ${fmtTime12(s.from)} – ${fmtTime12(s.to)}`);
}

/** Plain text kept in campaigns.visit_time for older screens and exports. */
export function visitTimeText(slots: VisitSlot[], schedule: CampaignSchedule | null): string {
  return visitLines(slots, schedule).join("; ").slice(0, 200);
}

/** Checks what the Create Campaign form sent. The weekly visit days default to the campaign's own weekdays. */
export function parseScheduleInput(input: {
  mode: string;
  dates: string[];
  weekdays: string[];
  slotsJson: string;
  startDate: string;
  /** The last day it runs (the end date). */
  deadline: string;
  earliest: string;
  onsite: boolean;
}): { error: string } | { schedule: CampaignSchedule; slots: VisitSlot[] } {
  let schedule: CampaignSchedule;
  if (input.mode === "single") schedule = { mode: "single" };
  else if (input.mode === "dates") {
    const dates = Array.from(new Set(input.dates.map((d) => d.trim()).filter((d) => DATE_RE.test(d)))).sort();
    if (!dates.length) return { error: "Pick at least one campaign date." };
    if (dates.length > MAX_SCHEDULE_DATES) return { error: `Pick up to ${MAX_SCHEDULE_DATES} campaign dates.` };
    if (dates.some((d) => d < input.earliest)) return { error: "Campaign dates can't be in the past." };
    if (dates.some((d) => (input.startDate && d < input.startDate) || (input.deadline && d > input.deadline))) {
      return { error: "Every campaign date has to be between the start date and the end date." };
    }
    schedule = { mode: "dates", dates };
  } else if (input.mode === "weekly") {
    const weekdays = sortDays(input.weekdays.filter(isWeekday));
    if (!weekdays.length) return { error: "Pick the days the campaign runs each week." };
    schedule = { mode: "weekly", weekdays };
  } else return { error: "Choose how the campaign runs: one day, selected dates or every week." };

  if (!input.onsite) return { schedule, slots: [] };
  let raw: unknown = [];
  try {
    raw = JSON.parse(input.slotsJson || "[]");
  } catch {
    raw = [];
  }
  const list = Array.isArray(raw) ? raw.slice(0, MAX_VISIT_SLOTS) : [];
  const slots: VisitSlot[] = [];
  for (const s of list as { days?: unknown; from?: unknown; to?: unknown }[]) {
    const from = String(s?.from ?? "");
    const to = String(s?.to ?? "");
    if (!TIME_RE.test(from) || !TIME_RE.test(to)) return { error: "Enter a start and end time for each visit time." };
    if (to <= from) return { error: "Each visit time has to end after it starts." };
    let days = Array.isArray(s?.days) ? sortDays(s.days.filter(isWeekday)) : [];
    if (schedule.mode === "weekly") {
      if (!days.length) days = schedule.weekdays ?? [];
    } else days = [];
    slots.push({ days, from, to });
  }
  if (!slots.length) return { error: "Add when creators can visit (the days and hours someone is there to help)." };
  return { schedule, slots };
}
