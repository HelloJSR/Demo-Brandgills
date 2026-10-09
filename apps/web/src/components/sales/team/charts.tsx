// Small SVG charts for Sales → My Team (no chart library).
import type { ReactNode } from "react";

/** Smooth sparkline with a soft fill. */
export function Sparkline({ values, width = 120, height = 36, className }: { values: number[]; width?: number; height?: number; className?: string }) {
  const max = Math.max(1, ...values);
  const min = Math.min(...values);
  const span = max - min || 1;
  const pts = values.map((v, i) => [(i / Math.max(1, values.length - 1)) * width, height - 4 - ((v - min) / span) * (height - 8)] as const);
  const r = (n: number) => Math.round(n * 10) / 10;
  const line = pts.map(([x, y], i) => `${i ? "L" : "M"}${r(x)},${r(y)}`).join(" ");
  return (
    <svg className={`stx-spark${className ? ` ${className}` : ""}`} viewBox={`0 0 ${width} ${height}`} width={width} height={height} aria-hidden>
      <path d={`${line} L${width},${height} L0,${height} Z`} className="stx-spark-fill" />
      <path d={line} className="stx-spark-line" />
      <circle cx={r(pts[pts.length - 1][0])} cy={r(pts[pts.length - 1][1])} r="2.6" className="stx-spark-dot" />
    </svg>
  );
}

/** Ring showing progress to a target, around an avatar. */
export function Ring({ pct, size = 46, stroke = 3.5, children }: { pct: number | null; size?: number; stroke?: number; children: ReactNode }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const p = pct === null ? 0 : Math.max(0, Math.min(100, pct));
  return (
    <span className="stx-ring" style={{ width: size, height: size }}>
      <svg viewBox={`0 0 ${size} ${size}`} width={size} height={size} aria-hidden>
        <circle cx={size / 2} cy={size / 2} r={r} className="stx-ring-bg" strokeWidth={stroke} />
        {pct !== null && <circle cx={size / 2} cy={size / 2} r={r} className="stx-ring-fg" strokeWidth={stroke} strokeDasharray={`${((p / 100) * c).toFixed(1)} ${c.toFixed(1)}`} transform={`rotate(-90 ${size / 2} ${size / 2})`} />}
      </svg>
      <span className="stx-ring-in">{children}</span>
    </span>
  );
}

/** Six bars for the last six months. */
export function MonthBars({ values, labels }: { values: number[]; labels: string[] }) {
  const max = Math.max(1, ...values);
  return (
    <div className="stx-bars">
      {values.map((v, i) => (
        <div key={labels[i]} className={i === values.length - 1 ? "is-now" : ""}>
          <span style={{ height: `${Math.max(4, (v / max) * 100)}%` }} title={`${labels[i]}: ${v.toLocaleString("en-US")}`} />
          <small>{labels[i]}</small>
        </div>
      ))}
    </div>
  );
}
