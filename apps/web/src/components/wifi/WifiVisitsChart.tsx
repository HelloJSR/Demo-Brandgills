"use client";

import { useState } from "react";

export interface ChartSeries {
  labels: string[];
  visits: number[];
  newGuests: number[];
  returning: number[];
}

type Mode = "visits" | "returning" | "hours";
const W = 640, H = 240, L = 40, R = 16, T = 14, B = 34, IW = W - L - R, IH = H - T - B;

function niceMax(v: number) {
  if (v <= 4) return 4;
  const p = 10 ** Math.floor(Math.log10(v));
  const n = v / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p;
}
function curve(pts: [number, number][]) {
  return pts.reduce((d, [x, y], i) => {
    if (!i) return `M${x},${y}`;
    const [px, py] = pts[i - 1];
    const c = (px + x) / 2;
    return `${d} C${c},${py} ${c},${y} ${x},${y}`;
  }, "");
}

/** Dashboard chart: visits and new guests, returning guests, or logins per hour. */
export function WifiVisitsChart({ months, days, hourly }: { months: ChartSeries; days: ChartSeries; hourly: number[] }) {
  const [mode, setMode] = useState<Mode>("visits");
  const [range, setRange] = useState<"months" | "days">("days");
  const s = range === "months" ? months : days;

  let body: React.ReactNode;
  let legend: React.ReactNode;
  if (mode === "hours") {
    // Daytime hours always, night hours only when someone logged in then.
    const hrs = hourly.map((v, h) => ({ h, v })).filter((x) => x.h >= 7 || x.v > 0);
    const max = niceMax(Math.max(1, ...hrs.map((x) => x.v)));
    const top = Math.max(...hrs.map((x) => x.v));
    const bw = IW / Math.max(1, hrs.length);
    body = (
      <>
        {[0, 1, 2, 3, 4].map((k) => {
          const y = T + (IH * k) / 4;
          return (
            <g key={k}>
              <line x1={L} x2={W - R} y1={y} y2={y} className="wf-grid" />
              <text x={L - 8} y={y + 4} textAnchor="end" className="wf-axis">
                {Math.round(max - (max * k) / 4)}
              </text>
            </g>
          );
        })}
        {hrs.map((x, i) => {
          const h = (x.v / max) * IH;
          const lx = L + i * bw + bw * 0.18;
          return (
            <g key={x.h}>
              <rect x={lx} y={T + IH - h} width={bw * 0.64} height={Math.max(h, 0)} rx={Math.min(6, bw * 0.3)} className={x.v === top && top > 0 ? "wf-bar top" : "wf-bar"}>
                <title>{`${x.h}:00 · ${x.v} logins`}</title>
              </rect>
              {(hrs.length <= 14 || i % 2 === 0) && (
                <text x={lx + bw * 0.32} y={H - 12} textAnchor="middle" className="wf-axis">
                  {x.h === 0 ? "12a" : x.h < 12 ? `${x.h}a` : x.h === 12 ? "12p" : `${x.h - 12}p`}
                </text>
              )}
            </g>
          );
        })}
      </>
    );
    legend = (
      <>
        <span><i className="gold" />Busiest hour</span>
        <span><i />Logins per hour (last 30 days)</span>
      </>
    );
  } else {
    const a = mode === "visits" ? s.visits : s.returning;
    const b = s.newGuests;
    const max = niceMax(Math.max(1, ...a, ...b));
    const n = Math.max(1, a.length - 1);
    const x = (i: number) => L + (i * IW) / n;
    const y = (v: number) => T + IH - (v / max) * IH;
    const pa = a.map((v, i) => [x(i), y(v)] as [number, number]);
    const pb = b.map((v, i) => [x(i), y(v)] as [number, number]);
    const step = Math.ceil(s.labels.length / 8);
    body = (
      <>
        <defs>
          <linearGradient id="wfA" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="var(--color-text)" stopOpacity=".14" />
            <stop offset="1" stopColor="var(--color-text)" stopOpacity="0" />
          </linearGradient>
          <linearGradient id="wfB" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#d9a856" stopOpacity=".3" />
            <stop offset="1" stopColor="#d9a856" stopOpacity="0" />
          </linearGradient>
        </defs>
        {[0, 1, 2, 3, 4].map((k) => {
          const yy = T + (IH * k) / 4;
          return (
            <g key={k}>
              <line x1={L} x2={W - R} y1={yy} y2={yy} className="wf-grid" />
              <text x={L - 8} y={yy + 4} textAnchor="end" className="wf-axis">
                {Math.round(max - (max * k) / 4)}
              </text>
            </g>
          );
        })}
        {pa.length > 1 && (
          <>
            <path d={`${curve(pa)} L${x(a.length - 1)},${T + IH} L${L},${T + IH} Z`} fill="url(#wfA)" />
            <path d={curve(pa)} className="wf-line ink" />
            <path d={`${curve(pb)} L${x(b.length - 1)},${T + IH} L${L},${T + IH} Z`} fill="url(#wfB)" />
            <path d={curve(pb)} className="wf-line gold" />
          </>
        )}
        {s.labels.map((l, i) =>
          i === s.labels.length - 1 || (i % step === 0 && s.labels.length - 1 - i >= Math.ceil(step / 2)) ? (
            <text key={i} x={x(i)} y={H - 12} textAnchor="middle" className="wf-axis">
              {l}
            </text>
          ) : null,
        )}
        {pa.map(([px, py], i) => (
          <circle key={i} cx={px} cy={py} r="9" fill="transparent">
            <title>{`${s.labels[i]} · ${a[i]} ${mode === "visits" ? "visits" : "returning"} · ${b[i]} new`}</title>
          </circle>
        ))}
      </>
    );
    legend = (
      <>
        <span><i />{mode === "visits" ? "Visits" : "Returning guests"}</span>
        <span><i className="gold" />New guests</span>
      </>
    );
  }

  return (
    <div className="card wf-card">
      <div className="wf-card-h">
        <div className="pill-tabs" role="tablist" aria-label="Chart">
          {(
            [
              ["visits", "Visits · New"],
              ["returning", "Returning"],
              ["hours", "Busy hours"],
            ] as [Mode, string][]
          ).map(([m, l]) => (
            <button key={m} type="button" role="tab" aria-selected={mode === m} className={`pill-tab${mode === m ? " active" : ""}`} onClick={() => setMode(m)}>
              {l}
            </button>
          ))}
        </div>
        {mode !== "hours" && (
          <div className="pill-tabs" aria-label="Range">
            <button type="button" className={`pill-tab${range === "days" ? " active" : ""}`} onClick={() => setRange("days")}>
              30 days
            </button>
            <button type="button" className={`pill-tab${range === "months" ? " active" : ""}`} onClick={() => setRange("months")}>
              6 months
            </button>
          </div>
        )}
      </div>
      <svg className="wf-chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="WiFi visits chart">
        {body}
      </svg>
      <div className="wf-legend">{legend}</div>
    </div>
  );
}
