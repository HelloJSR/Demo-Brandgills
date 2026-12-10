import Link from "next/link";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { isAgencyPortal } from "@/lib/portal";
import { toAgencyPath } from "@/lib/portal-path";
import { PageHeader } from "@/components/ui/PageHeader";
import { MetricCard } from "@/components/dashboard/MetricCard";
import { EmptyState } from "@/components/ui/EmptyState";
import { getWifiDaily, getWifiGuests, getWifiHourly, getWifiOutlets, getWifiSettings, wifiTimeZone, nowMs } from "@/lib/wifi/data";
import { WIFI_BASE } from "@/lib/wifi/types";

const DAY = 86400000;
const RANGES = [
  { days: 7, label: "7 days" },
  { days: 30, label: "30 days" },
  { days: 90, label: "90 days" },
  { days: 365, label: "12 months" },
];
const pct = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 100) : 0);

function trend(now: number, before: number): { label: string; up: boolean } | undefined {
  if (!before) return undefined;
  const d = Math.round(((now - before) / before) * 100);
  return { label: `${d >= 0 ? "+" : ""}${d}% vs previous`, up: d >= 0 };
}

function Bars({ rows, unit = "" }: { rows: { label: string; value: number }[]; unit?: string }) {
  const max = Math.max(0, ...rows.map((r) => r.value));
  if (!rows.length || max === 0) return <div className="wf-empty">No data in this period yet.</div>;
  return (
    <div className="wf-bars">
      {rows.map((r) => (
        <div className={`wf-hb${r.value === max ? " top" : ""}`} key={r.label}>
          <span title={r.label}>{r.label}</span>
          <span className="tr">
            <i style={{ width: `${(r.value / max) * 100}%` }} />
          </span>
          <em>
            {r.value.toLocaleString("en-US")}
            {unit}
          </em>
        </div>
      ))}
    </div>
  );
}

// WiFi Marketing → Statistics.
export default async function WifiStatsPage({ searchParams }: { searchParams: Promise<{ range?: string }> }) {
  const [{ range }, profile, agency] = await Promise.all([searchParams, getCurrentProfile(), isAgencyPortal()]);
  const href = (p: string) => (agency ? toAgencyPath(p) : p);
  const days = RANGES.find((r) => String(r.days) === range)?.days ?? 30;
  const tz = wifiTimeZone(profile.country);
  const now = nowMs();
  const fromIso = new Date(now - days * DAY).toISOString();
  const [daily, hourly, guests, outlets, settings] = await Promise.all([
    getWifiDaily(profile.id, new Date(now - 2 * days * DAY).toISOString(), tz),
    getWifiHourly(profile.id, fromIso, tz),
    getWifiGuests(profile.id),
    getWifiOutlets(profile.id),
    getWifiSettings(profile.id),
  ]);
  const fromDay = fromIso.slice(0, 10);
  const cur = daily.filter((r) => r.day >= fromDay);
  const prev = daily.filter((r) => r.day < fromDay);
  const sum = (rows: typeof daily, ret?: boolean) => rows.filter((r) => ret === undefined || r.is_returning === ret).reduce((n, r) => n + r.visits, 0);

  const visits = sum(cur), visitsBefore = sum(prev);
  const fresh = sum(cur, false), freshBefore = sum(prev, false);
  const back = sum(cur, true), backBefore = sum(prev, true);
  const active = guests.filter((g) => g.last_seen >= fromIso).length;
  const consent = guests.filter((g) => g.consent_offers).length;

  const weekdays = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((label, i) => ({
    label,
    value: cur.filter((r) => (new Date(`${r.day}T00:00:00Z`).getUTCDay() + 6) % 7 === i).reduce((n, r) => n + r.visits, 0),
  }));
  const byStore = outlets
    .map((o) => ({ label: o.name, value: cur.filter((r) => r.outlet_id === o.id).reduce((n, r) => n + r.visits, 0) }))
    .sort((a, b) => b.value - a.value);
  const hours = [...hourly]
    .sort((a, b) => b.visits - a.visits)
    .slice(0, 6)
    .sort((a, b) => a.hour - b.hour)
    .map((h) => ({ label: `${String(h.hour).padStart(2, "0")}:00 – ${String((h.hour + 1) % 24).padStart(2, "0")}:00`, value: h.visits }));

  // Answers to the form's choice questions, from every guest who answered.
  const questions = settings.fields
    .filter((f) => !f.builtin && ["choice", "dropdown", "checks", "yesno"].includes(f.type))
    .map((f) => {
      const counts = new Map<string, number>((f.type === "yesno" ? ["Yes", "No"] : f.options ?? []).map((o) => [o, 0]));
      for (const g of guests) {
        const v = g.answers?.[f.id]?.value;
        if (!v) continue;
        for (const part of f.type === "checks" ? v.split(", ") : [v]) if (counts.has(part)) counts.set(part, counts.get(part)! + 1);
      }
      return { id: f.id, label: f.label, rows: [...counts].map(([label, value]) => ({ label, value })) };
    });

  const r = 52, C = 2 * Math.PI * r, share = pct(consent, guests.length);

  return (
    <div>
      <PageHeader title="Statistics" sub="How your WiFi is used: visits, new and returning guests, stores, busy times and form answers." />
      <div className="wf-stats-top mb-16">
        <div className="pill-tabs" aria-label="Period">
          {RANGES.map((x) => (
            <Link key={x.days} href={href(`${WIFI_BASE}/stats?range=${x.days}`)} className={`pill-tab${x.days === days ? " active" : ""}`} aria-current={x.days === days ? "true" : undefined}>
              {x.label}
            </Link>
          ))}
        </div>
      </div>

      {guests.length === 0 && visits === 0 ? (
        <EmptyState icon="reports" title="No WiFi visits yet" desc="Numbers appear here once guests start logging in to your store WiFi." />
      ) : (
        <>
          <div className="grid grid-4 mb-16">
            <MetricCard label="WiFi visits" value={visits.toLocaleString("en-US")} icon="wifi" trend={trend(visits, visitsBefore)} />
            <MetricCard label="New guests" value={fresh.toLocaleString("en-US")} icon="users" trend={trend(fresh, freshBefore)} />
            <MetricCard label="Come back" value={`${pct(back, visits)}%`} icon="refresh" trend={trend(back, backBefore)} />
            <MetricCard label="Guests seen" value={active.toLocaleString("en-US")} icon="eye" note={`of ${guests.length} in total`} />
          </div>

          <div className="wf-sgrid">
            <div className="card wf-card">
              <div className="wf-card-h">
                <div>
                  <h3>Visits by day of the week</h3>
                  <p>Which days are busiest</p>
                </div>
              </div>
              <Bars rows={weekdays} />
            </div>
            <div className="card wf-card">
              <div className="wf-card-h">
                <div>
                  <h3>Busiest hours</h3>
                  <p>The six hours with the most logins</p>
                </div>
              </div>
              <Bars rows={hours} />
            </div>
            {outlets.length > 1 && (
              <div className="card wf-card">
                <div className="wf-card-h">
                  <div>
                    <h3>By store</h3>
                    <p>Visits at each store</p>
                  </div>
                </div>
                <Bars rows={byStore} />
              </div>
            )}
            <div className="card wf-card">
              <div className="wf-card-h">
                <div>
                  <h3>Offers</h3>
                  <p>Guests who said yes to offers</p>
                </div>
              </div>
              <div className="wf-ring">
                <svg viewBox="0 0 130 130" role="img" aria-label={`${share}% allowed offers`}>
                  <circle cx="65" cy="65" r={r} fill="none" stroke="var(--color-surface-alt)" strokeWidth="14" />
                  <circle cx="65" cy="65" r={r} fill="none" stroke="#d9a856" strokeWidth="14" strokeLinecap="round" strokeDasharray={`${(C * share) / 100} ${C}`} transform="rotate(-90 65 65)" />
                  <text x="65" y="72" textAnchor="middle" className="wf-ring-n">
                    {share}%
                  </text>
                </svg>
                <dl>
                  <dt>Can get offers</dt>
                  <dd>{consent.toLocaleString("en-US")} guests</dd>
                  <dt>Did not allow</dt>
                  <dd>{(guests.length - consent).toLocaleString("en-US")} guests</dd>
                </dl>
              </div>
            </div>
            {questions.map((q) => (
              <div className="card wf-card" key={q.id}>
                <div className="wf-card-h">
                  <div>
                    <h3>{q.label}</h3>
                    <p>Answers from the WiFi form, all time</p>
                  </div>
                </div>
                <Bars rows={q.rows} />
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
