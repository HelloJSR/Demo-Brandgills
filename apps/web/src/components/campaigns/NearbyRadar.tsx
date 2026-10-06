"use client";

import { useState } from "react";
import Link from "next/link";
import { Icon } from "@/components/icons/Icon";
import { RADIUS_STEPS, distanceLabel } from "@/lib/geo-distance";

// "Campaigns near me": the creator sits at the centre of a few circles; every
// campaign is a dot at its real distance. Pick a circle (slider, tick or the
// circle itself) to keep only what's inside it — nearest first.

export interface NearbyItem {
  id: string;
  title: string;
  brand: string;
  logoUrl: string | null;
  /** Straight-line distance from the creator. */
  km: number;
  payout: string | null;
  href: string;
}

const SIZE = 264;
const C = SIZE / 2;
/** Ring radii (px) for RADIUS_STEPS — evenly spaced so near campaigns aren't squashed together. */
const RING_R = [36, 64, 90, 112, 128];
const BOUNDS = [0, ...RADIUS_STEPS];
/** In the city: matches distanceLabel(). */
const CITY_KM = 15;

/** km → px from the centre, interpolating inside the ring the distance falls in. */
function toRadius(km: number): number {
  for (let i = 0; i < RADIUS_STEPS.length; i++) {
    if (km <= RADIUS_STEPS[i]) {
      const inner = i === 0 ? 14 : RING_R[i - 1];
      const t = (km - BOUNDS[i]) / (BOUNDS[i + 1] - BOUNDS[i]);
      return inner + (RING_R[i] - inner) * t;
    }
  }
  return RING_R[RING_R.length - 1] + 6;
}

/** Stable pseudo-random angle from the id, so a campaign keeps its spot between renders. */
function angleFor(id: string): number {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 2654435761) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 2246822507) >>> 0;
  return ((h % 3600) / 3600) * Math.PI * 2;
}

const r1 = (n: number) => Math.round(n * 10) / 10;
const stepLabel = (r: number) => `${r.toLocaleString("en-IN")} km`;

export function NearbyRadar({
  origin,
  items,
  total,
  remoteCount,
  radius,
  onRadius,
  includeRemote,
  onIncludeRemote,
  countryLabel,
  currencyCode,
}: {
  origin: { label: string; located: boolean } | null;
  /** Campaigns that could be placed on the map (remote ones excluded). */
  items: NearbyItem[];
  /** Every campaign that passes the other filters. */
  total: number;
  /** Campaigns open to creators anywhere. */
  remoteCount: number;
  radius: number;
  onRadius: (km: number) => void;
  includeRemote: boolean;
  onIncludeRemote: (v: boolean) => void;
  countryLabel?: string;
  currencyCode?: string;
}) {
  const [hidden, setHidden] = useState(false);

  if (!origin) {
    return (
      <section className="nb nb-cta">
        <span className="nb-ic">
          <Icon name="discovery" size={20} />
        </span>
        <div>
          <b>See collaborations nearest to you</b>
          <p>Add your city to your profile and campaigns will be sorted by distance — your own city first, then widening outwards.</p>
        </div>
        <Link href="/creator/profile/edit" className="btn btn-gold btn-sm">
          Add my city
        </Link>
      </section>
    );
  }
  if (!origin.located) {
    return (
      <section className="nb nb-cta">
        <span className="nb-ic">
          <Icon name="discovery" size={20} />
        </span>
        <div>
          <b>We couldn&apos;t place &ldquo;{origin.label}&rdquo; on the map yet</b>
          <p>Distances will appear here once your location is recognised. Showing everything in your country meanwhile.</p>
        </div>
      </section>
    );
  }

  const counts = RADIUS_STEPS.map((r) => items.filter((i) => i.km <= r).length);
  const sorted = [...items].sort((a, b) => a.km - b.km);
  const inCircle = radius ? sorted.filter((i) => i.km <= radius) : sorted;
  const nearest = sorted[0];
  const cityCount = items.filter((i) => i.km < CITY_KM).length;
  const activeIdx = RADIUS_STEPS.findIndex((r) => r === radius);
  const sliderValue = activeIdx >= 0 ? activeIdx : RADIUS_STEPS.length;
  // First wider circle that has something in it (for the empty state).
  const widerIdx = RADIUS_STEPS.findIndex((r, i) => radius !== 0 && r > radius && counts[i] > 0);
  const initial = origin.label.trim().slice(0, 1).toUpperCase() || "•";
  const summary = radius ? `Within ${stepLabel(radius)} · ${inCircle.length} campaign${inCircle.length === 1 ? "" : "s"}` : `Anywhere · ${total} campaign${total === 1 ? "" : "s"}`;
  const beamR = RING_R[RING_R.length - 1] + 6;

  if (hidden) {
    return (
      <section className="nb nb-slim">
        <span className="nb-ic sm">
          <Icon name="discovery" size={16} />
        </span>
        <b>Campaigns near {origin.label}</b>
        <span className="nb-slim-sum">{summary}</span>
        <button type="button" className="nb-toggle" onClick={() => setHidden(false)}>
          Show map
        </button>
      </section>
    );
  }

  return (
    <section className="nb">
      <div className="nb-radar">
        <svg viewBox={`0 0 ${SIZE} ${SIZE}`} role="img" aria-label={`Campaigns around ${origin.label}`}>
          <defs>
            <radialGradient id="nb-disc" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="var(--color-gold)" stopOpacity="0.34" />
              <stop offset="100%" stopColor="var(--color-gold)" stopOpacity="0.08" />
            </radialGradient>
            <linearGradient id="nb-sweep" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="var(--color-gold)" stopOpacity="0" />
              <stop offset="100%" stopColor="var(--color-gold)" stopOpacity="0.38" />
            </linearGradient>
          </defs>

          {RING_R.map((r, i) => ({ r, i }))
            .reverse()
            .map(({ r, i }) => {
              const on = activeIdx >= 0 && i <= activeIdx;
              return (
                <circle
                  key={i}
                  cx={C}
                  cy={C}
                  r={r}
                  className={`nb-ring${on ? " on" : ""}${activeIdx === i ? " sel" : ""}`}
                  fill={on ? "url(#nb-disc)" : "transparent"}
                  onClick={() => onRadius(radius === RADIUS_STEPS[i] ? 0 : RADIUS_STEPS[i])}
                >
                  <title>{`Within ${stepLabel(RADIUS_STEPS[i])} · ${counts[i]} campaign${counts[i] === 1 ? "" : "s"}`}</title>
                </circle>
              );
            })}

          {/* distance labels on the ring edges */}
          {RING_R.map((r, i) => (
            <text key={`t${i}`} x={C} y={r1(C - r - 3)} textAnchor="middle" className={`nb-tick${activeIdx === i ? " sel" : ""}`} pointerEvents="none">
              {RADIUS_STEPS[i] >= 1000 ? "1,000" : RADIUS_STEPS[i]}
            </text>
          ))}

          {/* the sweeping beam */}
          <g className="nb-sweep" pointerEvents="none">
            <path
              d={`M ${C} ${C} L ${C + beamR} ${C} A ${beamR} ${beamR} 0 0 0 ${r1(C + beamR * Math.cos(-0.7))} ${r1(C + beamR * Math.sin(-0.7))} Z`}
              fill="url(#nb-sweep)"
            />
          </g>

          {/* one dot per campaign, at its real distance */}
          {sorted.map((it) => {
            const a = angleFor(it.id);
            const rad = toRadius(it.km);
            const x = r1(C + rad * Math.cos(a));
            const y = r1(C + rad * Math.sin(a));
            const inside = !radius || it.km <= radius;
            return (
              <Link key={it.id} href={it.href} aria-label={`${it.title} — ${distanceLabel(Math.round(it.km))}`}>
                <g className={`nb-dot${inside ? "" : " out"}`}>
                  <circle cx={x} cy={y} r={11} className="nb-dot-hit" />
                  <circle cx={x} cy={y} r={4.6} className="nb-dot-core" />
                  <title>{`${it.title} · ${it.brand} · ${distanceLabel(Math.round(it.km))}`}</title>
                </g>
              </Link>
            );
          })}

          <circle cx={C} cy={C} r={20} className="nb-pulse" />
          <circle cx={C} cy={C} r={13} className="nb-me" />
          <text x={C} y={C + 4.5} textAnchor="middle" className="nb-me-letter" pointerEvents="none">
            {initial}
          </text>
        </svg>
        <span className="nb-you">You · {origin.label}</span>
      </div>

      <div className="nb-main">
        <div className="nb-top">
          <div className="nb-head">
            <b>Campaigns near {origin.label}</b>
            <span>Nearest first — widen the circle to reach more cities.</span>
          </div>
          <div className="nb-tags">
            {countryLabel && (
              <span className="nb-tag">
                <Icon name="discovery" size={11} /> {countryLabel}
                {currencyCode ? ` · ${currencyCode}` : ""}
              </span>
            )}
            <button type="button" className="nb-toggle" onClick={() => setHidden(true)}>
              Hide map
            </button>
          </div>
        </div>

        <div className="nb-stats">
          <div>
            <small>Nearest</small>
            <b>{nearest ? (nearest.km < CITY_KM ? "In city" : `${Math.round(nearest.km).toLocaleString("en-IN")} km`) : "—"}</b>
          </div>
          <div>
            <small>In your city</small>
            <b>{cityCount}</b>
          </div>
          <div>
            <small>≤ 250 km</small>
            <b>{counts[2]}</b>
          </div>
          <div>
            <small>Remote</small>
            <b>{remoteCount}</b>
          </div>
        </div>

        <div className="nb-scale">
          <input
            type="range"
            min={0}
            max={RADIUS_STEPS.length}
            step={1}
            value={sliderValue}
            style={{ ["--p" as string]: `${(sliderValue / RADIUS_STEPS.length) * 100}%` }}
            onChange={(e) => {
              const v = Number(e.target.value);
              onRadius(v >= RADIUS_STEPS.length ? 0 : RADIUS_STEPS[v]);
            }}
            aria-label="Distance from you"
            aria-valuetext={radius ? `Within ${stepLabel(radius)}` : "Anywhere"}
          />
          <div className="nb-ticks" role="group" aria-label="Distance from you">
            {RADIUS_STEPS.map((r, i) => (
              <button type="button" key={r} className={`${radius === r ? "active" : ""}${counts[i] === 0 ? " is-zero" : ""}`} onClick={() => onRadius(r)}>
                {stepLabel(r)} <em>{counts[i]}</em>
              </button>
            ))}
            <button type="button" className={radius === 0 ? "active" : ""} onClick={() => onRadius(0)}>
              Anywhere <em>{total}</em>
            </button>
          </div>
        </div>

        <label className="nb-remote">
          <input type="checkbox" checked={includeRemote} onChange={(e) => onIncludeRemote(e.target.checked)} />
          <span>
            Include remote / pan-country campaigns <em>{remoteCount}</em>
          </span>
        </label>
      </div>

      <aside className="nb-list" aria-label="Nearest campaigns">
        <div className="nb-list-head">
          <b>Nearest to you</b>
          <span>{summary}</span>
        </div>
        {inCircle.length > 0 ? (
          <ul>
            {inCircle.slice(0, 3).map((it) => (
              <li key={it.id}>
                <Link href={it.href}>
                  <span className="nb-logo" style={it.logoUrl ? { backgroundImage: `url('${it.logoUrl}')` } : undefined}>
                    {!it.logoUrl && it.brand.slice(0, 1).toUpperCase()}
                  </span>
                  <span className="nb-li-main">
                    <b>{it.title}</b>
                    <small>
                      {it.brand}
                      {it.payout ? ` · ${it.payout}` : ""}
                    </small>
                  </span>
                  <span className="nb-km">{it.km < CITY_KM ? "In city" : `${Math.round(it.km).toLocaleString("en-IN")} km`}</span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <div className="nb-empty">
            <b>Nothing within {radius ? stepLabel(radius) : "reach"} yet</b>
            {widerIdx >= 0 ? (
              <>
                <p>
                  Widen the circle to {stepLabel(RADIUS_STEPS[widerIdx])} to see {counts[widerIdx]} campaign{counts[widerIdx] === 1 ? "" : "s"}.
                </p>
                <button type="button" className="btn btn-gold btn-sm" onClick={() => onRadius(RADIUS_STEPS[widerIdx])}>
                  Widen to {stepLabel(RADIUS_STEPS[widerIdx])}
                </button>
              </>
            ) : (
              <p>New collaborations appear here as brands post them.</p>
            )}
          </div>
        )}
      </aside>
    </section>
  );
}
