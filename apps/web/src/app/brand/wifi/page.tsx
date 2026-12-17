import Link from "next/link";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { currentWorkspaceRole } from "@/lib/workspace";
import { isAgencyPortal } from "@/lib/portal";
import { toAgencyPath } from "@/lib/portal-path";
import { PageHeader } from "@/components/ui/PageHeader";
import { MetricCard } from "@/components/dashboard/MetricCard";
import { Icon } from "@/components/icons/Icon";
import { WifiVisitsChart, type ChartSeries } from "@/components/wifi/WifiVisitsChart";
import { WifiOffers } from "@/components/wifi/WifiOffers";
import { WifiInsights, type InsightTip } from "@/components/wifi/WifiInsights";
import { WifiHeatmap } from "@/components/wifi/WifiHeatmap";
import { WifiLive } from "@/components/wifi/WifiLive";
import { WifiMiniCalendar, type MiniDay } from "@/components/wifi/WifiMiniCalendar";
import { dayKey, getWifiDaily, getWifiGuests, getWifiHeat, getWifiHourly, getWifiLive, getWifiOffers, getWifiOutletHealth, getWifiOutlets, getWifiReminders, getWifiSends, getWifiSettings, wifiTimeZone, type DailyRow, nowMs } from "@/lib/wifi/data";
import { WIFI_BASE, offerReach, type WifiGuest, type WifiOutlet } from "@/lib/wifi/types";
import { AT_RISK_DAYS, birthdayMonth, daysSince, outletState, type OutletHealth, type WifiSend } from "@/lib/wifi/upgrades";

const DAY = 86400000;
const pct = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 100) : 0);

function series(rows: DailyRow[], keys: string[], keyOf: (day: string) => string, label: (k: string) => string): ChartSeries {
  const idx = new Map(keys.map((k, i) => [k, i]));
  const visits = keys.map(() => 0), returning = keys.map(() => 0);
  for (const r of rows) {
    const i = idx.get(keyOf(r.day));
    if (i === undefined) continue;
    visits[i] += r.visits;
    if (r.is_returning) returning[i] += r.visits;
  }
  return { labels: keys.map(label), visits, returning, newGuests: visits.map((v, i) => v - returning[i]) };
}

/** Dashboard tips: simple rules on the brand's own data, so they change when the brand acts on them. */
function buildTips(guests: WifiGuest[], outlets: WifiOutlet[], health: Record<string, OutletHealth>, sends: WifiSend[], now: number, month: number): InsightTip[] {
  const C = `${WIFI_BASE}/customers`, O = `${WIFI_BASE}/outlets`;
  const tips: InsightTip[] = [];
  const got = (key: string, days: number) => new Set(sends.filter((s) => s.offer_key === key && s.guest_id && daysSince(s.created_at, now) <= days).map((s) => s.guest_id as string));
  const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;

  const risk = guests.filter((g) => g.visits > 1 && daysSince(g.last_seen, now) >= AT_RISK_DAYS);
  const missed = got("miss", AT_RISK_DAYS);
  const riskLeft = risk.filter((g) => g.consent_offers && !missed.has(g.id));
  const riskSent = risk.filter((g) => missed.has(g.id));
  if (riskLeft.length)
    tips.push({ id: `risk-${riskLeft.length}`, tone: "warn", icon: "warning", kicker: "Needs attention", text: [
        { t: plural(risk.length, "regular guest"), em: true },
        { t: ` ${risk.length === 1 ? "hasn't" : "haven't"} come back in ${AT_RISK_DAYS} days.` },
        ...(riskLeft.length < risk.length ? [{ t: ` ${riskLeft.length} can get an offer.` }] : []),
      ], actions: [{ label: 'Send "We miss you"', href: `${C}?seg=risk&send=1` }, { label: "See them", href: `${C}?seg=risk` }] });
  else if (riskSent.length)
    tips.push({ id: `riskdone-${riskSent.length}`, tone: "up", icon: "checkCircle", kicker: "Done", text: [{ t: '"We miss you" went to ' }, { t: plural(riskSent.length, "guest"), em: true }, { t: ". Who comes back shows up in Customers." }], actions: [{ label: "See them", href: `${C}?seg=risk` }] });

  for (const o of outlets) {
    const h = health[o.id];
    if (outletState(o, h, now) !== "warn" || !h?.last_at) continue;
    const hours = Math.round((now - new Date(h.last_at).getTime()) / 3600000);
    tips.push({ id: `router-${o.id}-${h.last_at.slice(0, 13)}`, tone: "warn", icon: "wifi", kicker: "Store check", text: [{ t: o.name, em: true }, { t: ` had no WiFi logins for ${hours} hours. The router may need a look.` }], actions: [{ label: "Check the store", href: `${O}?setup=${o.id}` }] });
  }

  const rising = outlets
    .map((o) => ({ o, h: health[o.id] }))
    .filter((x) => x.h && x.h.prevWeek >= 5 && x.h.week > x.h.prevWeek)
    .map((x) => ({ ...x, pct: Math.round(((x.h!.week - x.h!.prevWeek) / x.h!.prevWeek) * 100) }))
    .filter((x) => x.pct >= 10)
    .sort((a, b) => b.pct - a.pct)[0];
  if (rising)
    tips.push({ id: `up-${rising.o.id}-${rising.pct}`, tone: "up", icon: "trendUp", kicker: "Good news", text: [{ t: "Visits at " }, { t: rising.o.name, em: true }, { t: " are up " }, { t: `${rising.pct}%`, em: true }, { t: " on last week." }], actions: [{ label: "See busy times", href: "#wf-heat" }] });

  const bdayGot = got("bday", 60);
  const bday = guests.filter((g) => birthdayMonth(g.birthday) === month && g.consent_offers && !bdayGot.has(g.id));
  if (bday.length)
    tips.push({ id: `bday-${month}-${bday.length}`, tone: "info", icon: "calendar", kicker: "Coming up", text: [{ t: plural(bday.length, "guest"), em: true }, { t: ` ${bday.length === 1 ? "has" : "have"} a birthday this month and ${bday.length === 1 ? "hasn't" : "haven't"} had the birthday offer yet.` }], actions: [{ label: "Send birthday offer", href: `${C}?seg=bday&send=1` }, { label: "See them", href: `${C}?seg=bday` }] });

  for (const o of outlets) {
    if (outletState(o, health[o.id], now) !== "new") continue;
    tips.push({ id: `setup-${o.id}`, tone: "info", icon: "building", kicker: "Finish setup", text: [{ t: o.name, em: true }, { t: " isn't connected yet. It takes about 10 minutes." }], actions: [{ label: "Set up the router", href: `${O}?setup=${o.id}` }] });
  }
  return tips;
}

// WiFi Marketing → Dashboard.
export default async function WifiDashboardPage() {
  const profile = await getCurrentProfile();
  const tz = wifiTimeZone(profile.country);
  const now = nowMs();
  const settings = await getWifiSettings(profile.id);
  const [outlets, guests, offers, daily, hourly, live, role, agency, heat, health, sends] = await Promise.all([
    getWifiOutlets(profile.id),
    getWifiGuests(profile.id),
    getWifiOffers(profile.id),
    getWifiDaily(profile.id, new Date(now - 190 * DAY).toISOString(), tz),
    getWifiHourly(profile.id, new Date(now - 30 * DAY).toISOString(), tz),
    getWifiLive(profile.id, settings.session_hours),
    currentWorkspaceRole(),
    isAgencyPortal(),
    getWifiHeat(profile.id, new Date(now - 84 * DAY).toISOString(), tz),
    getWifiOutletHealth(profile.id, tz, now),
    getWifiSends(profile.id, 90),
  ]);
  const href = (p: string) => (agency ? toAgencyPath(p) : p);

  const dayKeys = Array.from({ length: 30 }, (_, i) => dayKey(new Date(now - (29 - i) * DAY), tz));
  const today = dayKeys[29];
  const monthKeys = Array.from({ length: 6 }, (_, i) => {
    const [y, m] = today.split("-").map(Number);
    const d = new Date(Date.UTC(y, m - 1 - (5 - i), 1));
    return d.toISOString().slice(0, 7);
  });
  const days = series(daily, dayKeys, (d) => d, (k) => new Date(`${k}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }));
  const months = series(daily, monthKeys, (d) => d.slice(0, 7), (k) => new Date(`${k}-01T00:00:00Z`).toLocaleDateString("en-GB", { month: "short", timeZone: "UTC" }));
  const hours = Array.from({ length: 24 }, (_, h) => hourly.find((x) => x.hour === h)?.visits ?? 0);

  const visits30 = days.visits.reduce((a, b) => a + b, 0);
  const returning30 = days.returning.reduce((a, b) => a + b, 0);
  const new30 = visits30 - returning30;
  const consent = guests.filter((g) => g.consent_offers).length;
  const reach = Object.fromEntries(offers.map((o) => [o.id, offerReach(o, guests, now)]));
  // This month at a glance: a dot on days with a guest birthday or a reminder.
  const [ty, tm] = today.split("-").map(Number);
  const first = new Date(Date.UTC(ty, tm - 1, 1));
  const calStart = new Date(first.getTime() - ((first.getUTCDay() + 6) % 7) * DAY);
  const calDays = Array.from({ length: 42 }, (_, i) => new Date(calStart.getTime() + i * DAY));
  const iso = (d: Date) => d.toISOString().slice(0, 10);
  const reminders = await getWifiReminders(profile.id, iso(calDays[0]), iso(calDays[41]));
  const birthdays = new Set(guests.map((g) => g.birthday).filter(Boolean));
  const miniDays: MiniDay[] = calDays.map((d) => {
    const k = iso(d);
    const dm = `${String(d.getUTCDate()).padStart(2, "0")}/${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
    return { key: k, day: d.getUTCDate(), out: d.getUTCMonth() !== tm - 1, today: k === today, marked: birthdays.has(dm) || reminders.some((r) => r.on_date === k) };
  });
  const shiftMonth = (n: number) => new Date(Date.UTC(ty, tm - 1 + n, 1)).toISOString().slice(0, 7);

  const tips = buildTips(guests, outlets, health, sends, now, Number(today.slice(5, 7)));

  return (
    <div>
      <PageHeader title="WiFi Marketing" sub="Guests join your store WiFi with a short form. See who comes, who comes back, and bring them back with offers." />

      {outlets.length === 0 && (
        <div className="card wf-start mb-16">
          <div>
            <h3>Set up WiFi Marketing in three steps</h3>
            <ol>
              <li>Add your store and its WiFi name.</li>
              <li>Choose what the WiFi login form asks.</li>
              <li>Print the store&apos;s QR poster and put its login page link in the store router.</li>
            </ol>
          </div>
          <Link href={href(`${WIFI_BASE}/outlets`)} className="btn btn-primary">
            <Icon name="plus" size={14} /> Add your first store
          </Link>
        </div>
      )}

      <WifiInsights tips={tips} />

      <div className="grid grid-4 mb-16">
        <MetricCard label="WiFi visits" value={visits30.toLocaleString("en-US")} icon="wifi" note="Last 30 days" />
        <MetricCard label="New guests" value={new30.toLocaleString("en-US")} icon="users" note="First visit, last 30 days" />
        <MetricCard label="Come back" value={`${pct(returning30, visits30)}%`} icon="refresh" note="Visits by returning guests" />
        <MetricCard label="Offers allowed" value={`${pct(consent, guests.length)}%`} icon="checkCircle" note={`${consent} of ${guests.length} guests`} />
      </div>

      <WifiHeatmap rows={heat} outlets={outlets.map((o) => ({ id: o.id, name: o.name }))} cut4={dayKey(new Date(now - 27 * DAY), tz)} cut12={dayKey(new Date(now - 83 * DAY), tz)} />

      <div className="wf-dash wf-dash4">
        <WifiVisitsChart months={months} days={days} hourly={hours} />

        <WifiMiniCalendar
          title={first.toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" })}
          days={miniDays}
          calendarHref={href(`${WIFI_BASE}/calendar`)}
          prevHref={href(`${WIFI_BASE}/calendar?m=${shiftMonth(-1)}`)}
          nextHref={href(`${WIFI_BASE}/calendar?m=${shiftMonth(1)}`)}
        />
        <WifiLive live={live} outlets={outlets.map((o) => ({ id: o.id, name: o.name }))} sessionHours={settings.session_hours} tz={tz} />

        <WifiOffers offers={offers} reach={reach} canEdit={role !== "viewer"} />
      </div>
    </div>
  );
}
