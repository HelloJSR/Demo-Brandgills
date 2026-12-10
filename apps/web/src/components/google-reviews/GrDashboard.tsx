import Link from "next/link";
import { toAgencyPath } from "@/lib/portal-path";
import { MetricCard } from "@/components/dashboard/MetricCard";
import { Icon } from "@/components/icons/Icon";
import { GrSummary } from "@/components/google-reviews/GrSummary";
import { GrMap } from "@/components/google-reviews/GrMap";
import { ago, GR_BASE, isAlert, reputationScore, TOPICS, weeklySummary, type GrConnection, type GrLocation, type GrReview, type GrSettings } from "@/lib/google-reviews/types";

const DAY = 86400000;
const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0);

function ScoreRing({ score, label }: { score: number; label: string }) {
  const r = 52;
  const c = 2 * Math.PI * r;
  return (
    <div className="gr-ring">
      <svg viewBox="0 0 120 120" aria-hidden>
        <defs>
          <linearGradient id="grRing" x1="0" x2="1" y1="0" y2="1">
            <stop offset="0" stopColor="#f8cc5c" />
            <stop offset="1" stopColor="#b8893a" />
          </linearGradient>
        </defs>
        <circle cx="60" cy="60" r={r} className="gr-ring-bg" />
        <circle cx="60" cy="60" r={r} className="gr-ring-fg" strokeDasharray={c} strokeDashoffset={c - (c * score) / 100} />
      </svg>
      <div className="gr-ring-v">
        <b>{score}</b>
        <span>{label}</span>
      </div>
    </div>
  );
}

function Stars({ n }: { n: number }) {
  return (
    <span className="gr-stars" aria-label={`${n} out of 5`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <i key={i} className={i <= Math.round(n) ? "on" : ""}>
          ★
        </i>
      ))}
    </span>
  );
}

/** Google Reviews → Dashboard (everything the page shows, from data passed in). */
export function GrDashboard({ settings, conn, locations, reviews, now, agency }: { settings: GrSettings; conn: GrConnection | null; locations: GrLocation[]; reviews: GrReview[]; now: number; agency: boolean }) {
  const href = (p: string) => (agency ? toAgencyPath(p) : p);
  const locName = new Map(locations.map((l) => [l.id, l.title]));

  const rep = reputationScore(reviews, locations, now);
  const last30 = reviews.filter((r) => now - new Date(r.reviewed_at).getTime() <= 30 * DAY);
  const totalG = locations.reduce((a, l) => a + l.total_reviews, 0);
  const avg = totalG ? locations.reduce((a, l) => a + (l.rating ?? 0) * l.total_reviews, 0) / totalG : reviews.length ? reviews.reduce((a, r) => a + r.rating, 0) / reviews.length : 0;
  const replied = reviews.filter((r) => r.reply).length;
  const waiting = reviews.filter((r) => !r.reply);
  const drafts = reviews.filter((r) => !r.reply && r.draft).length;
  const alerts = reviews.filter((r) => !r.reply && !r.alert_seen && isAlert(r, settings));
  const newestAlert = alerts[0];

  // Rating trend: the last 6 months.
  const months = Array.from({ length: 6 }, (_, i) => {
    const d = new Date(now);
    d.setUTCDate(1);
    d.setUTCMonth(d.getUTCMonth() - (5 - i));
    return d.toISOString().slice(0, 7);
  });
  const trend = months.map((m) => {
    const rs = reviews.filter((r) => r.reviewed_at.slice(0, 7) === m);
    return { m, n: rs.length, avg: rs.length ? rs.reduce((a, r) => a + r.rating, 0) / rs.length : null };
  });
  const maxN = Math.max(1, ...trend.map((t) => t.n));

  const byStar = [5, 4, 3, 2, 1].map((s) => ({ s, n: reviews.filter((r) => r.rating === s).length }));
  const sent = (["pos", "mix", "neu", "neg"] as GrReview["sentiment"][]).map((k) => ({ k, n: reviews.filter((r) => r.sentiment === k).length }));
  const topics = TOPICS.map(([t]) => ({
    t,
    good: reviews.filter((r) => r.topics.some((x) => x.t === t && !x.neg)).length,
    bad: reviews.filter((r) => r.topics.some((x) => x.t === t && x.neg)).length,
  }))
    .filter((x) => x.good + x.bad > 0)
    .sort((a, b) => b.good + b.bad - (a.good + a.bad));

  const summaryRows = last30.length >= 3 ? last30 : reviews;
  const variants = [weeklySummary(summaryRows, locations, 0), weeklySummary(summaryRows, locations, 1)];
  const connected = conn?.status === "connected";

  return (
    <div className="gr">


      {newestAlert && (
        <Link href={href(`${GR_BASE}/alerts`)} className="gr-alertbar mb-16">
          <span className="gr-alertbar-ic">
            <Icon name="warning" size={16} />
          </span>
          <span>
            <b>
              {alerts.length} negative review{alerts.length === 1 ? "" : "s"} need{alerts.length === 1 ? "s" : ""} you
            </b>
            <small>
              Latest: {newestAlert.rating}★ from {newestAlert.reviewer_name ?? "a customer"} at {locName.get(newestAlert.location_id) ?? "your store"}, {ago(newestAlert.reviewed_at, now)}
            </small>
          </span>
          <span className="btn btn-primary btn-sm">Reply now</span>
        </Link>
      )}

      {!connected && (
        <div className="card gr-start mb-16">
          <div>
            <h3>{conn?.status === "expired" ? "Your Google sign-in has expired" : "Connect your Google Business Profile"}</h3>
            <p className="gr-muted">
              {conn?.status === "expired"
                ? "Sign in again so new reviews keep coming in and replies can be published."
                : "Bring in every location's reviews, reply from here, and let AI answer the happy ones for you. You can still add locations by hand and print review QR posters."}
            </p>
          </div>
          <Link href={href(`${GR_BASE}/locations`)} className="btn btn-primary">
            <Icon name="google" size={14} /> {conn?.status === "expired" ? "Connect again" : "Connect Google"}
          </Link>
        </div>
      )}

      <div className="gr-hero mb-16">
        <div className="card gr-rep">
          <div className="gr-card-h">
            <h3>Reputation Score</h3>
            <span className="gr-muted">Out of 100</span>
          </div>
          <div className="gr-rep-body">
            <ScoreRing score={rep.score} label={rep.label} />
            <ul className="gr-factors">
              {rep.factors.map((f) => (
                <li key={f.t}>
                  <span>{f.t}</span>
                  <em>{f.s}</em>
                  <i>
                    <b style={{ width: `${f.v}%` }} />
                  </i>
                </li>
              ))}
            </ul>
          </div>
        </div>
        <GrSummary variants={variants} period={last30.length >= 3 ? "Last 30 days" : "All reviews"} />
      </div>

      <div className="grid grid-4 mb-16">
        <MetricCard label="Google rating" value={avg ? avg.toFixed(1) : "—"} icon="star" note={`${(totalG || reviews.length).toLocaleString("en-US")} reviews`} />
        <MetricCard label="New reviews" value={last30.length} icon="trendUp" note="Last 30 days" />
        <MetricCard label="Reply rate" value={`${pct(replied, reviews.length)}%`} icon="reply" note={`${waiting.length} waiting`} />
        <MetricCard label="AI drafts" value={drafts} icon="ai" note="Waiting for your approval" />
      </div>

      <div className="gr-grid3 mb-16">
        <div className="card">
          <div className="gr-card-h">
            <h3>Rating trend</h3>
            <span className="gr-muted">Last 6 months</span>
          </div>
          <div className="gr-trend">
            {trend.map((t) => (
              <div key={t.m} className="gr-trend-col" title={`${t.n} reviews${t.avg ? `, ${t.avg.toFixed(1)}★ average` : ""}`}>
                <em>{t.avg ? t.avg.toFixed(1) : "–"}</em>
                <i style={{ height: `${Math.max(4, (t.n / maxN) * 100)}%` }} />
                <span>{new Date(`${t.m}-01T00:00:00Z`).toLocaleDateString("en-GB", { month: "short", timeZone: "UTC" })}</span>
              </div>
            ))}
          </div>
        </div>
        <div className="card">
          <div className="gr-card-h">
            <h3>Star breakdown</h3>
          </div>
          <ul className="gr-bars">
            {byStar.map((b) => (
              <li key={b.s}>
                <span>{b.s}★</span>
                <i>
                  <b style={{ width: `${pct(b.n, reviews.length)}%` }} />
                </i>
                <em>{b.n}</em>
              </li>
            ))}
          </ul>
        </div>
        <div className="card">
          <div className="gr-card-h">
            <h3>How customers feel</h3>
          </div>
          <div className="gr-sent">
            {sent.map((s) => (s.n ? <i key={s.k} className={s.k} style={{ flex: s.n }} title={`${s.n}`} /> : null))}
            {!reviews.length && <i className="none" style={{ flex: 1 }} />}
          </div>
          <ul className="gr-sent-legend">
            {sent.map((s) => (
              <li key={s.k}>
                <i className={s.k} /> {{ pos: "Positive", mix: "Mixed", neu: "Neutral", neg: "Negative" }[s.k]} <b>{pct(s.n, reviews.length)}%</b>
              </li>
            ))}
          </ul>
        </div>
      </div>

      <div className="gr-grid2 mb-16">
        <div className="card">
          <div className="gr-card-h">
            <h3>What reviews talk about</h3>
            <Link href={href(`${GR_BASE}/reviews`)} className="gr-link">
              All reviews <Icon name="arrowRight" size={12} />
            </Link>
          </div>
          {topics.length ? (
            <ul className="gr-topics">
              {topics.map((t) => (
                <li key={t.t}>
                  <span>{t.t}</span>
                  <i>
                    <b className="good" style={{ flex: t.good }} />
                    <b className="bad" style={{ flex: t.bad }} />
                  </i>
                  <em>
                    <span className="gr-up">{t.good} 👍</span> <span className="gr-down">{t.bad} 👎</span>
                  </em>
                </li>
              ))}
            </ul>
          ) : (
            <p className="gr-muted">Topics like food, staff and waiting time show up here once reviews come in.</p>
          )}
        </div>
        <div className="card">
          <div className="gr-card-h">
            <h3>Waiting for a reply</h3>
            <Link href={href(`${GR_BASE}/reviews?f=waiting`)} className="gr-link">
              Reply <Icon name="arrowRight" size={12} />
            </Link>
          </div>
          {waiting.length ? (
            <ul className="gr-wait">
              {waiting.slice(0, 5).map((r) => (
                <li key={r.id}>
                  <Link href={href(`${GR_BASE}/reviews?r=${r.id}`)}>
                    <Stars n={r.rating} />
                    <span className="gr-wait-t">
                      <b>{r.reviewer_name ?? "Customer"}</b>
                      <small>{(r.comment ?? "Rating only").slice(0, 80)}</small>
                    </span>
                    <span className="gr-muted">{ago(r.reviewed_at, now)}</span>
                    {r.draft && <span className="gr-chip gold">AI draft</span>}
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="gr-muted">{reviews.length ? "Every review has a reply. Nice work!" : "No reviews yet."}</p>
          )}
        </div>
      </div>

      <div className="gr-grid2">
        <div className="card">
          <div className="gr-card-h">
            <h3>Locations map</h3>
          </div>
          <GrMap points={locations.filter((l) => l.lat != null && l.lng != null).map((l) => ({ id: l.id, title: l.title, lat: l.lat!, lng: l.lng!, rating: l.rating }))} />
        </div>
        <div className="card">
          <div className="gr-card-h">
            <h3>Locations</h3>
            <Link href={href(`${GR_BASE}/locations`)} className="gr-link">
              Manage <Icon name="arrowRight" size={12} />
            </Link>
          </div>
          {locations.length ? (
            <table className="gr-table">
              <thead>
                <tr>
                  <th>Location</th>
                  <th>Rating</th>
                  <th>Reviews</th>
                  <th>Waiting</th>
                </tr>
              </thead>
              <tbody>
                {locations.map((l) => {
                  const mine = reviews.filter((r) => r.location_id === l.id);
                  const lr = l.rating ?? (mine.length ? mine.reduce((a, r) => a + r.rating, 0) / mine.length : null);
                  return (
                    <tr key={l.id}>
                      <td>
                        <b>{l.title}</b>
                        {l.address && <small>{l.address}</small>}
                      </td>
                      <td>{lr ? `${lr.toFixed(1)} ★` : "—"}</td>
                      <td>{(l.total_reviews || mine.length).toLocaleString("en-US")}</td>
                      <td>{mine.filter((r) => !r.reply).length || "—"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          ) : (
            <p className="gr-muted">No locations yet. Connect Google or add one by hand on Locations &amp; QR.</p>
          )}
        </div>
      </div>
    </div>
  );
}
