import "server-only";
import { createClient } from "@/lib/supabase/server";
import { timeZoneForCountry } from "@/lib/timezone";
import { DEFAULT_SETTINGS, cleanFields, type WifiGuest, type WifiOffer, type WifiOutlet, type WifiReminder, type WifiSettings } from "@/lib/wifi/types";
import { cleanFilter, cleanPoster, type GuestRhythm, type OutletHealth, type WifiSegment, type WifiSend } from "@/lib/wifi/upgrades";

// WiFi Marketing: what the brand pages read (row level security keeps each
// brand to its own rows).

const OUTLET_COLS = "id, code, name, city, ssid, wifi_password, router, active, created_at";
const GUEST_COLS = "id, mobile, name, email, birthday, answers, consent_offers, visits, first_outlet_id, last_outlet_id, first_seen, last_seen";
// Added by migration 0091 (WiFi upgrades). Until it runs, pages read the older columns.
const OUTLET_COLS_0091 = `${OUTLET_COLS}, setup_steps, poster`;
const GUEST_COLS_0091 = `${GUEST_COLS}, tags, note`;
/** Migration 0107: archived guests. */
const GUEST_COLS_0107 = `${GUEST_COLS_0091}, archived_at`;
const isMissingColumn = (e: { code?: string; message?: string } | null) => !!e && (e.code === "42703" || e.code === "PGRST204" || /column .* does not exist/i.test(e.message ?? ""));
const isMissing = (e: { code?: string; message?: string } | null) => !!e && (isMissingColumn(e) || e.code === "42P01" || e.code === "PGRST205" || e.code === "PGRST202" || /does not exist|schema cache|could not find the function/i.test(e.message ?? ""));

/** True until migration 0091 (WiFi upgrades) has been run. */
export async function wifiUpgradesMissing(): Promise<boolean> {
  const supabase = await createClient();
  const { error } = await supabase.from("wifi_segments").select("id").limit(1);
  return isMissing(error);
}

/** True until migration 0087 has been run. */
export async function wifiMissingMigration(): Promise<boolean> {
  const supabase = await createClient();
  const { error } = await supabase.from("wifi_outlets").select("id").limit(1);
  return !!error && (error.code === "42P01" || error.code === "PGRST205" || /does not exist|schema cache/i.test(error.message));
}

export function wifiTimeZone(country: string | null | undefined): string {
  return timeZoneForCountry(country) ?? "Asia/Dubai";
}

export async function getWifiSettings(brandId: string): Promise<WifiSettings> {
  const supabase = await createClient();
  const { data } = await supabase.from("wifi_settings").select("*").eq("brand_id", brandId).maybeSingle();
  if (!data) return DEFAULT_SETTINGS;
  return {
    fields: Array.isArray(data.fields) && data.fields.length ? cleanFields(data.fields) : DEFAULT_SETTINGS.fields,
    welcome_title: data.welcome_title ?? null,
    welcome_text: data.welcome_text ?? null,
    session_hours: data.session_hours ?? 2,
    remember_days: data.remember_days ?? 30,
    after_connect: data.after_connect ?? "nothing",
    after_url: data.after_url ?? null,
  };
}

export async function getWifiOutlets(brandId: string): Promise<WifiOutlet[]> {
  const supabase = await createClient();
  const first = await supabase.from("wifi_outlets").select(OUTLET_COLS_0091).eq("brand_id", brandId).order("created_at");
  const data: unknown[] | null = isMissingColumn(first.error) ? (await supabase.from("wifi_outlets").select(OUTLET_COLS).eq("brand_id", brandId).order("created_at")).data : first.data;
  return ((data ?? []) as WifiOutlet[]).map((o) => ({ ...o, setup_steps: o.setup_steps ?? 0, poster: cleanPoster(o.poster) }));
}

/** Every guest of the brand, newest visit first (read in pages of 1,000). */
export async function getWifiGuests(brandId: string, max = 10000): Promise<WifiGuest[]> {
  const supabase = await createClient();
  const out: WifiGuest[] = [];
  let cols = GUEST_COLS_0107;
  for (let from = 0; from < max; from += 1000) {
    let { data, error } = await supabase.from("wifi_guests").select(cols).eq("brand_id", brandId).order("last_seen", { ascending: false }).range(from, from + 999);
    // Older databases: step down to the columns they have.
    while (isMissingColumn(error) && cols !== GUEST_COLS) {
      cols = cols === GUEST_COLS_0107 ? GUEST_COLS_0091 : GUEST_COLS;
      ({ data, error } = await supabase.from("wifi_guests").select(cols).eq("brand_id", brandId).order("last_seen", { ascending: false }).range(from, from + 999));
    }
    out.push(...((data ?? []) as unknown as WifiGuest[]).map((g) => ({ ...g, tags: g.tags ?? [], note: g.note ?? null, archived_at: g.archived_at ?? null })));
    if (!data || data.length < 1000) break;
  }
  return out;
}

export async function getWifiOffers(brandId: string): Promise<WifiOffer[]> {
  const supabase = await createClient();
  const { data } = await supabase.from("wifi_offers").select("id, name, trigger, trigger_n, channel, message, active, created_at").eq("brand_id", brandId).order("created_at");
  return (data ?? []) as WifiOffer[];
}

export async function getWifiReminders(brandId: string, fromDate: string, toDate: string): Promise<WifiReminder[]> {
  const supabase = await createClient();
  const { data } = await supabase.from("wifi_reminders").select("id, on_date, note").eq("brand_id", brandId).gte("on_date", fromDate).lte("on_date", toDate).order("on_date");
  return (data ?? []) as WifiReminder[];
}

export interface DailyRow {
  day: string;
  outlet_id: string | null;
  is_returning: boolean;
  visits: number;
}
export async function getWifiDaily(brandId: string, fromIso: string, tz: string): Promise<DailyRow[]> {
  const supabase = await createClient();
  const out: DailyRow[] = [];
  for (let from = 0; from < 50000; from += 1000) {
    const { data, error } = await supabase.rpc("wifi_visits_daily", { p_brand: brandId, p_from: fromIso, p_tz: tz }).range(from, from + 999);
    if (error || !data) break;
    out.push(...(data as DailyRow[]).map((r) => ({ ...r, visits: Number(r.visits) })));
    if (data.length < 1000) break;
  }
  return out;
}

export async function getWifiHourly(brandId: string, fromIso: string, tz: string): Promise<{ hour: number; visits: number }[]> {
  const supabase = await createClient();
  const { data } = await supabase.rpc("wifi_visits_hourly", { p_brand: brandId, p_from: fromIso, p_tz: tz });
  return ((data ?? []) as { hour: number; visits: number }[]).map((r) => ({ hour: Number(r.hour), visits: Number(r.visits) }));
}

export interface LiveVisit {
  id: string;
  created_at: string;
  outlet_id: string | null;
  is_returning: boolean;
  form_skipped: boolean;
  guest: { id: string; name: string | null; mobile: string; visits: number } | null;
}
/** Logins inside the WiFi session time: the guests who are most likely still on the WiFi. */
export async function getWifiLive(brandId: string, sessionHours: number): Promise<LiveVisit[]> {
  const supabase = await createClient();
  const since = new Date(Date.now() - sessionHours * 3600000).toISOString();
  const { data } = await supabase
    .from("wifi_visits")
    .select("id, created_at, outlet_id, is_returning, form_skipped, guest:wifi_guests(id, name, mobile, visits)")
    .eq("brand_id", brandId)
    .gte("created_at", since)
    .order("created_at", { ascending: false })
    .limit(50);
  return (data ?? []) as unknown as LiveVisit[];
}

/** "YYYY-MM-DD" for a date in the brand's time zone. */
export function dayKey(d: Date, tz: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}

/**
 * Each guest's rhythm from their visits in the last 90 days, in the brand's time zone:
 * days seen in the last 7, how many visits fall on a weekend, and the usual time of day.
 */
export async function getWifiRhythm(brandId: string, tz: string, now: number): Promise<Record<string, GuestRhythm>> {
  const supabase = await createClient();
  const since = new Date(now - 90 * 86400000).toISOString();
  const rows: { guest_id: string | null; created_at: string }[] = [];
  for (let from = 0; from < 50000; from += 1000) {
    const { data, error } = await supabase.from("wifi_visits").select("guest_id, created_at").eq("brand_id", brandId).gte("created_at", since).order("created_at", { ascending: false }).range(from, from + 999);
    if (error || !data?.length) break;
    rows.push(...(data as { guest_id: string | null; created_at: string }[]));
    if (data.length < 1000) break;
  }
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23", weekday: "short" });
  const dayNum = (key: string) => Math.round(Date.UTC(+key.slice(0, 4), +key.slice(5, 7) - 1, +key.slice(8, 10)) / 86400000);
  const today = dayNum(dayKey(new Date(now), tz));
  const acc = new Map<string, { days: Set<number>; weekend: number; total: number; slots: number[] }>();
  for (const r of rows) {
    if (!r.guest_id) continue;
    const p = Object.fromEntries(parts.formatToParts(new Date(r.created_at)).map((x) => [x.type, x.value]));
    const ago = today - dayNum(`${p.year}-${p.month}-${p.day}`);
    const hour = Number(p.hour);
    const a = acc.get(r.guest_id) ?? { days: new Set<number>(), weekend: 0, total: 0, slots: [0, 0, 0] };
    if (ago >= 0 && ago <= 6) a.days.add(ago);
    if (p.weekday === "Sat" || p.weekday === "Sun") a.weekend++;
    a.total++;
    a.slots[hour < 12 ? 0 : hour < 17 ? 1 : 2]++;
    acc.set(r.guest_id, a);
  }
  const out: Record<string, GuestRhythm> = {};
  for (const [id, a] of acc) {
    out[id] = { days7: a.days.size, week: [0, 1, 2, 3, 4, 5, 6].map((d) => a.days.has(d)), weekend: a.total ? a.weekend / a.total : 0, slot: a.slots.indexOf(Math.max(...a.slots)) };
  }
  return out;
}

/** The current time for server pages (kept out of the render body for the purity lint rule). */
export function nowMs(): number {
  return Date.now();
}

// ---------------------------------------------------------------------------
// Upgrades (migration 0091): guest groups, offers sent, busy-time map, store health
// ---------------------------------------------------------------------------

export async function getWifiSegments(brandId: string): Promise<WifiSegment[]> {
  const supabase = await createClient();
  // "*": the filters column only exists once migration 0098 has been run.
  const { data } = await supabase.from("wifi_segments").select("*").eq("brand_id", brandId).order("created_at");
  return ((data ?? []) as (WifiSegment & { filters?: unknown })[]).map((s) => ({ ...s, filters: s.filters ? cleanFilter(s.filters) : null }));
}

/** Offers sent in the last `days` days, newest first. */
export async function getWifiSends(brandId: string, days = 400): Promise<WifiSend[]> {
  const supabase = await createClient();
  const since = new Date(Date.now() - days * 86400000).toISOString();
  const out: WifiSend[] = [];
  for (let from = 0; from < 20000; from += 1000) {
    const { data } = await supabase
      .from("wifi_offer_sends")
      .select("id, guest_id, offer_key, offer_name, code, status, created_at")
      .eq("brand_id", brandId)
      .gte("created_at", since)
      .order("created_at", { ascending: false })
      .range(from, from + 999);
    out.push(...((data ?? []) as WifiSend[]));
    if (!data || data.length < 1000) break;
  }
  return out;
}

export interface HeatRow {
  day: string;
  hour: number;
  outlet_id: string | null;
  visits: number;
  returning: number;
}
/** Logins per day, hour and store since `fromIso` (brand time zone). Empty until migration 0091. */
export async function getWifiHeat(brandId: string, fromIso: string, tz: string): Promise<HeatRow[]> {
  const supabase = await createClient();
  const out: HeatRow[] = [];
  for (let from = 0; from < 50000; from += 1000) {
    const { data, error } = await supabase.rpc("wifi_visits_heat", { p_brand: brandId, p_from: fromIso, p_tz: tz }).range(from, from + 999);
    if (error || !data) break;
    out.push(...(data as HeatRow[]).map((r) => ({ ...r, hour: Number(r.hour), visits: Number(r.visits), returning: Number(r.returning) })));
    if (data.length < 1000) break;
  }
  return out;
}

/** Per store: last login ever, all-time logins, and logins today / this week / last week. */
export async function getWifiOutletHealth(brandId: string, tz: string, now: number): Promise<Record<string, OutletHealth>> {
  const supabase = await createClient();
  const [lastRes, daily] = await Promise.all([
    supabase.rpc("wifi_outlet_last_visit", { p_brand: brandId }),
    getWifiDaily(brandId, new Date(now - 15 * 86400000).toISOString(), tz),
  ]);
  let last = (lastRes.data ?? []) as { outlet_id: string; last_at: string; total: number }[];
  if (lastRes.error) {
    // Before migration 0091: the latest login per store from recent visits.
    const { data: recent } = await supabase.from("wifi_visits").select("outlet_id, created_at").eq("brand_id", brandId).not("outlet_id", "is", null).order("created_at", { ascending: false }).limit(2000);
    const seen = new Map<string, { outlet_id: string; last_at: string; total: number }>();
    for (const v of (recent ?? []) as { outlet_id: string; created_at: string }[]) {
      const row = seen.get(v.outlet_id);
      if (row) row.total += 1;
      else seen.set(v.outlet_id, { outlet_id: v.outlet_id, last_at: v.created_at, total: 1 });
    }
    last = Array.from(seen.values());
  }
  const today = dayKey(new Date(now), tz);
  const weekAgo = dayKey(new Date(now - 7 * 86400000), tz);
  const twoWeeksAgo = dayKey(new Date(now - 14 * 86400000), tz);
  const out: Record<string, OutletHealth> = {};
  const get = (id: string) => (out[id] ??= { last_at: null, total: 0, today: 0, week: 0, prevWeek: 0 });
  for (const r of last) {
    const h = get(r.outlet_id);
    h.last_at = r.last_at;
    h.total = Number(r.total);
  }
  for (const r of daily) {
    if (!r.outlet_id) continue;
    const h = get(r.outlet_id);
    if (r.day === today) h.today += r.visits;
    if (r.day > weekAgo) h.week += r.visits;
    else if (r.day > twoWeeksAgo) h.prevWeek += r.visits;
  }
  return out;
}
