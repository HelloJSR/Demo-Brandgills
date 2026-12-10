import "server-only";
import type { WifiGuest, WifiOffer, WifiOutlet, WifiReminder, WifiSettings } from "@/lib/wifi/types";
import type { GuestRhythm, OutletHealth, WifiSegment, WifiSend } from "@/lib/wifi/upgrades";
import { dayKey, type DailyRow, type HeatRow, type LiveVisit } from "@/lib/wifi/data";
import { demoStore } from "@/lib/demo/store";

// The WiFi Marketing data loaders, answered from the demo data (same names and shapes as
// lib/wifi/data.ts). Used only by the /zz-captive demo pages, which are copies of the real
// pages with their imports pointed here.

export { dayKey, wifiTimeZone, nowMs, type DailyRow, type HeatRow, type LiveVisit } from "@/lib/wifi/data";

const d = () => demoStore().wifi;

export async function wifiMissingMigration(): Promise<boolean> {
  return false;
}
export async function wifiUpgradesMissing(): Promise<boolean> {
  return false;
}
export async function getWifiSettings(_brandId: string): Promise<WifiSettings> {
  return d().settings;
}
export async function getWifiOutlets(_brandId: string): Promise<WifiOutlet[]> {
  return d().outlets;
}
export async function getWifiGuests(_brandId: string, max = 10000): Promise<WifiGuest[]> {
  return [...d().guests].sort((a, b) => b.last_seen.localeCompare(a.last_seen)).slice(0, max);
}
export async function getWifiOffers(_brandId: string): Promise<WifiOffer[]> {
  return d().offers;
}
export async function getWifiReminders(_brandId: string, fromDate: string, toDate: string): Promise<WifiReminder[]> {
  return d().reminders.filter((r) => r.on_date >= fromDate && r.on_date <= toDate);
}
export async function getWifiDaily(_brandId: string, fromIso: string, tz: string): Promise<DailyRow[]> {
  const from = Date.parse(fromIso);
  const rows = new Map<string, DailyRow>();
  for (const v of d().visits) {
    if (v.at < from) continue;
    const day = dayKey(new Date(v.at), tz);
    const key = `${day}|${v.outlet_id}|${v.returning}`;
    const row = rows.get(key) ?? { day, outlet_id: v.outlet_id, is_returning: v.returning, visits: 0 };
    row.visits++;
    rows.set(key, row);
  }
  return [...rows.values()];
}
const hourIn = (t: number, tz: string) => Number(new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", hourCycle: "h23" }).format(new Date(t)));
export async function getWifiHourly(_brandId: string, fromIso: string, tz: string): Promise<{ hour: number; visits: number }[]> {
  const from = Date.parse(fromIso);
  const hours = Array.from({ length: 24 }, (_, hour) => ({ hour, visits: 0 }));
  for (const v of d().visits) if (v.at >= from) hours[hourIn(v.at, tz)].visits++;
  return hours.filter((h) => h.visits > 0);
}
export async function getWifiHeat(_brandId: string, fromIso: string, tz: string): Promise<HeatRow[]> {
  const from = Date.parse(fromIso);
  const rows = new Map<string, HeatRow>();
  for (const v of d().visits) {
    if (v.at < from) continue;
    const day = dayKey(new Date(v.at), tz);
    const hour = hourIn(v.at, tz);
    const key = `${day}|${hour}|${v.outlet_id}`;
    const row = rows.get(key) ?? { day, hour, outlet_id: v.outlet_id, visits: 0, returning: 0 };
    row.visits++;
    if (v.returning) row.returning++;
    rows.set(key, row);
  }
  return [...rows.values()];
}
export async function getWifiLive(_brandId: string, sessionHours: number): Promise<LiveVisit[]> {
  const data = d();
  const since = Date.now() - sessionHours * 3600000;
  const byId = new Map(data.guests.map((g) => [g.id, g]));
  return data.visits
    .filter((v) => v.at >= since)
    .slice(0, 50)
    .map((v) => {
      const g = v.guest_id ? byId.get(v.guest_id) : undefined;
      return { id: v.id, created_at: new Date(v.at).toISOString(), outlet_id: v.outlet_id, is_returning: v.returning, form_skipped: v.skipped, guest: g ? { id: g.id, name: g.name, mobile: g.mobile, visits: g.visits } : null };
    });
}
export async function getWifiRhythm(_brandId: string, _tz: string, _now: number): Promise<Record<string, GuestRhythm>> {
  return d().rhythm;
}
export async function getWifiSegments(_brandId: string): Promise<WifiSegment[]> {
  return d().segments;
}
export async function getWifiSends(_brandId: string, days = 400): Promise<WifiSend[]> {
  const since = Date.now() - days * 86400000;
  return d().sends.filter((s) => Date.parse(s.created_at) >= since);
}
export async function getWifiOutletHealth(_brandId: string, _tz: string, _now: number): Promise<Record<string, OutletHealth>> {
  return d().health;
}

/** A guest's last 20 logins (the Customers drawer). */
export function demoGuestVisits(guestId: string): { created_at: string; outlet_id: string | null }[] {
  return d()
    .visits.filter((v) => v.guest_id === guestId)
    .slice(0, 20)
    .map((v) => ({ created_at: new Date(v.at).toISOString(), outlet_id: v.outlet_id }));
}
