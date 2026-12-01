import { getCurrentProfile } from "@/lib/auth/require-role";
import { currentWorkspaceRole } from "@/lib/workspace";
import { PageHeader } from "@/components/ui/PageHeader";
import { WifiCalendar, type CalCell, type CalEvent } from "@/components/wifi/WifiCalendar";
import { dayKey, getWifiDaily, getWifiGuests, getWifiOffers, getWifiReminders, wifiTimeZone, nowMs } from "@/lib/wifi/data";

const DAY = 86400000;
const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

// WiFi Marketing → Calendar: guest birthdays, the brand's reminders, visits per day and the usual busy day.
export default async function WifiCalendarPage({ searchParams }: { searchParams: Promise<{ m?: string }> }) {
  const [{ m }, profile] = await Promise.all([searchParams, getCurrentProfile()]);
  const tz = wifiTimeZone(profile.country);
  const todayKey = dayKey(new Date(), tz);
  const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(m ?? "") ? m! : todayKey.slice(0, 7);
  const [y, mo] = month.split("-").map(Number);
  const first = new Date(Date.UTC(y, mo - 1, 1));
  const lead = (first.getUTCDay() + 6) % 7;
  const start = new Date(first.getTime() - lead * DAY);
  const cells = Array.from({ length: 42 }, (_, i) => new Date(start.getTime() + i * DAY));
  const key = (d: Date) => d.toISOString().slice(0, 10);
  const shift = (n: number) => new Date(Date.UTC(y, mo - 1 + n, 1)).toISOString().slice(0, 7);

  const [guests, offers, reminders, daily, recent, role] = await Promise.all([
    getWifiGuests(profile.id),
    getWifiOffers(profile.id),
    getWifiReminders(profile.id, key(cells[0]), key(cells[41])),
    getWifiDaily(profile.id, new Date(cells[0].getTime() - DAY).toISOString(), tz),
    getWifiDaily(profile.id, new Date(nowMs() - 56 * DAY).toISOString(), tz),
    currentWorkspaceRole(),
  ]);

  const visitsOn = new Map<string, number>();
  for (const r of daily) visitsOn.set(r.day, (visitsOn.get(r.day) ?? 0) + r.visits);
  // The weekday with the most visits over the last 8 weeks.
  const perWeekday = [0, 0, 0, 0, 0, 0, 0];
  for (const r of recent) perWeekday[new Date(`${r.day}T00:00:00Z`).getUTCDay()] += r.visits;
  const busiest = perWeekday.some((v) => v > 0) ? perWeekday.indexOf(Math.max(...perWeekday)) : -1;
  const birthdayOffer = offers.find((o) => o.trigger === "birthday" && o.active);

  const byBirthday = new Map<string, string[]>();
  for (const g of guests) if (g.birthday) byBirthday.set(g.birthday, [...(byBirthday.get(g.birthday) ?? []), g.name || `+${g.mobile.slice(-4)}`]);

  const out: CalCell[] = cells.map((d) => {
    const k = key(d);
    const inMonth = d.getUTCMonth() === mo - 1;
    const events: CalEvent[] = [];
    if (inMonth) {
      const dm = `${String(d.getUTCDate()).padStart(2, "0")}/${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
      for (const n of byBirthday.get(dm) ?? []) events.push({ kind: "birthday", text: `Birthday: ${n}`, sub: birthdayOffer ? `"${birthdayOffer.name}" goes to them` : "No birthday offer is on" });
      for (const r of reminders.filter((x) => x.on_date === k)) events.push({ kind: "reminder", text: r.note, sub: "Your reminder", id: r.id });
      if (d.getUTCDay() === busiest && k >= todayKey) events.push({ kind: "busy", text: "Usually busy", sub: `${WEEKDAYS[busiest]}s get the most WiFi logins` });
    }
    return { key: k, day: d.getUTCDate(), out: !inMonth, visits: visitsOn.get(k) ?? 0, events };
  });

  return (
    <div>
      <PageHeader title="Calendar" sub="Guest birthdays, your reminders and how busy each day was." />
      <WifiCalendar
        key={month}
        monthLabel={first.toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" })}
        prev={shift(-1)}
        next={shift(1)}
        thisMonth={todayKey.slice(0, 7)}
        todayKey={todayKey}
        cells={out}
        canEdit={role !== "viewer"}
      />
    </div>
  );
}
