import { WEEKDAYS, type CampaignSchedule, type DeadlineRule, type VisitSlot, type Weekday } from "@brandgills/shared";
import { fmtDays, fmtTime12, readSchedule, readVisitSlots } from "@/lib/campaign-schedule";

// When a creator's delivery clock starts, for the deal's chat:
//   visit   on-site campaign: the creator confirms which campaign day they come in;
//           the days to deliver count from that day.
//   event   on-site, one-day campaign: the creator confirms they'll be there.
//   product product campaign: the creator taps "Received"; the days count from then.
//   service service-based (digital item) campaign: the brand shares a link, user ID and
//           password; the creator taps "Received"; the days count from then.
// No server or browser APIs, so the server action and the chat panel share it.

export type KickoffKind = "visit" | "event" | "product" | "service";

/** What the brand shares for a service campaign (collaborations.service_access, migration 0109). */
export interface ServiceAccess {
  link: string;
  user: string;
  password: string;
  /** Coupon / voucher / invite code. */
  code: string;
  /** How to use it (steps, plan to pick…). */
  notes: string;
  /** YYYY-MM-DD the access stops working, "" when it doesn't. */
  validUntil: string;
  /** The creator reported they can't use it (cleared when the brand updates the access). */
  issue: string;
  issueAt: string;
}
export function readServiceAccess(raw: unknown): ServiceAccess | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const s = (v: unknown) => (typeof v === "string" ? v : "");
  const a = { link: s(o.link), user: s(o.user), password: s(o.password), code: s(o.code), notes: s(o.notes), validUntil: /^d{4}-d{2}-d{2}$/.test(s(o.validUntil)) ? s(o.validUntil) : "", issue: s(o.issue), issueAt: s(o.issueAt) };
  return a.link || a.user || a.password || a.code ? a : null;
}

export interface KickoffState {
  kind: KickoffKind;
  /** Days to deliver, counted from the visit / receiving the product (null: a fixed deadline). */
  days: number | null;
  /** Where to come (visit / event). */
  place: string | null;
  /** Days the creator can pick (YYYY-MM-DD). Empty for a weekly campaign: any matching day in range. */
  dates: string[];
  /** Weekly campaign: the days of the week and the range the creator picks a day from. */
  weekdays: Weekday[];
  rangeFrom: string | null;
  rangeTo: string | null;
  slots: VisitSlot[];
  visitOn: string | null;
  visitConfirmedAt: string | null;
  shippedAt: string | null;
  tracking: string | null;
  receivedAt: string | null;
  clockStartedAt: string | null;
  dueAt: string | null;
  /** Service campaigns: the access the brand shared (only the two sides of the deal see it). */
  service: ServiceAccess | null;
}

export interface KickoffCampaign {
  execution_mode: string | null;
  start_date: string | null;
  end_date?: string | null;
  visit_location: string | null;
  eligibility?: { schedule?: unknown; visit_slots?: unknown; deadline_rule?: DeadlineRule | null } | null;
}

/** India time: campaigns are run in IST, so "a day" ends at 23:59:59 IST. */
const TZ = "+05:30";
export const todayIst = (now = Date.now()) => new Date(now + 5.5 * 3600_000).toISOString().slice(0, 10);
export const addDaysIso = (iso: string, days: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
export const weekdayOf = (iso: string): Weekday => WEEKDAYS[(new Date(`${iso}T00:00:00Z`).getUTCDay() + 6) % 7];

/** Which kickoff a campaign has, or null (online promotion with no product, older campaigns). */
export function kickoffKind(c: KickoffCampaign, schedule: CampaignSchedule | null): KickoffKind | null {
  if (c.execution_mode === "onsite") return schedule?.mode === "single" ? "event" : "visit";
  const rule = c.eligibility?.deadline_rule;
  if (c.execution_mode === "remote" && rule?.mode === "after" && rule.from === "product") return "product";
  if (c.execution_mode === "remote" && rule?.mode === "after" && rule.from === "service") return "service";
  return null;
}

/** The days the creator may choose for the visit (from today on). */
export function visitDateChoices(schedule: CampaignSchedule | null, startDate: string | null, today = todayIst()): string[] {
  if (schedule?.mode === "single") return startDate && startDate >= today ? [startDate] : [];
  if (schedule?.mode === "dates") return (schedule.dates ?? []).filter((d) => d >= today);
  return [];
}

/** Is `day` one the creator may pick? */
export function isVisitDayAllowed(k: Pick<KickoffState, "dates" | "weekdays" | "rangeFrom" | "rangeTo">, day: string, today = todayIst()): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || day < today) return false;
  if (k.dates.length) return k.dates.includes(day);
  if (!k.weekdays.length) return !!k.rangeFrom && day >= k.rangeFrom && (!k.rangeTo || day <= k.rangeTo);
  return (!k.rangeFrom || day >= k.rangeFrom) && (!k.rangeTo || day <= k.rangeTo) && k.weekdays.includes(weekdayOf(day));
}

/** "11 am to 5 pm" for that day, from the brand's visit hours. */
export function hoursOn(slots: VisitSlot[], day: string | null): string | null {
  const wd = day ? weekdayOf(day) : null;
  const on = slots.filter((s) => !wd || !s.days.length || s.days.includes(wd));
  // No day picked yet and different hours on different days: name the days.
  const named = !wd && on.length > 1;
  return on.length ? on.map((s) => `${named && s.days.length ? `${fmtDays(s.days)} ` : ""}${fmtTime12(s.from)} to ${fmtTime12(s.to)}`).join(", ") : null;
}

/** Visit / event: the clock starts on the visit day; due at the end of the day `days` later. */
export function visitDue(visitOn: string, days: number | null): { startedAt: string; dueAt: string | null } {
  return { startedAt: `${visitOn}T00:00:00${TZ}`, dueAt: days ? new Date(`${addDaysIso(visitOn, days)}T23:59:59${TZ}`).toISOString() : null };
}

/** Product: the clock starts when the creator receives it; due `days` × 24 h later. */
export function productDue(receivedAt: string, days: number | null): string | null {
  return days ? new Date(Date.parse(receivedAt) + days * 86_400_000).toISOString() : null;
}

export interface KickoffRow {
  visit_on: string | null;
  visit_confirmed_at: string | null;
  product_shipped_at: string | null;
  product_tracking: string | null;
  product_received_at: string | null;
  clock_started_at: string | null;
  due_at: string | null;
  /** Service campaigns (migration 0109). */
  service_access?: unknown;
}
// "*": service_access only exists once migration 0109 has been run.
export const KICKOFF_SELECT = "*";

/** The deal's kickoff, from its campaign and the collaboration row; null when the campaign has none. */
export function buildKickoff(c: KickoffCampaign, row: KickoffRow | null): KickoffState | null {
  const schedule = readSchedule(c.eligibility?.schedule);
  const kind = kickoffKind(c, schedule);
  if (!kind) return null;
  const rule = c.eligibility?.deadline_rule;
  // An open range (weekly, or an older campaign with no saved schedule): any day from start to end.
  const open = !schedule || schedule.mode === "weekly";
  return {
    kind,
    days: rule?.mode === "after" && rule.days ? rule.days : null,
    place: c.visit_location?.trim() || null,
    dates: visitDateChoices(schedule, c.start_date),
    weekdays: schedule?.mode === "weekly" ? (schedule.weekdays ?? []) : [],
    rangeFrom: open ? c.start_date : null,
    rangeTo: open ? (c.end_date ?? null) : null,
    slots: readVisitSlots(c.eligibility?.visit_slots),
    visitOn: row?.visit_on ?? null,
    visitConfirmedAt: row?.visit_confirmed_at ?? null,
    shippedAt: row?.product_shipped_at ?? null,
    tracking: row?.product_tracking ?? null,
    receivedAt: row?.product_received_at ?? null,
    clockStartedAt: row?.clock_started_at ?? null,
    dueAt: row?.due_at ?? null,
    service: readServiceAccess(row?.service_access),
  };
}
