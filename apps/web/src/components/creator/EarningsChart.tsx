import Link from "next/link";
import { Icon } from "@/components/icons/Icon";
import { fmtNumber } from "@/lib/format";

// Creator → Reports → "Earnings · last 6 months": y-axis with dashed grid, a
// smooth gold curve with a dot per month and the best month highlighted.
// Pure render (no hooks), so it works in the server-rendered report.

const W = 600;
const H = 180;
const STEPS = 4;

/** A round axis maximum (10, 20, 25, 40, 50, 100, …) at or above `n`. */
function niceMax(n: number) {
  if (n <= 0) return STEPS * 10;
  const raw = n / STEPS;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((f) => f * mag).find((s) => s >= raw) ?? 10 * mag;
  return step * STEPS;
}

/** Smooth path through the points (Catmull-Rom → Bézier), kept inside the plot so it never dips below zero. */
function smooth(pts: [number, number][]) {
  if (pts.length < 2) return "";
  const r = (n: number) => Math.round(n * 10) / 10;
  const y = (n: number) => r(Math.max(0, Math.min(H, n)));
  let d = `M${r(pts[0][0])},${r(pts[0][1])}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const [x0, y0] = pts[i - 1] ?? pts[i];
    const [x1, y1] = pts[i];
    const [x2, y2] = pts[i + 1];
    const [x3, y3] = pts[i + 2] ?? pts[i + 1];
    d += ` C${r(x1 + (x2 - x0) / 6)},${y(y1 + (y2 - y0) / 6)} ${r(x2 - (x3 - x1) / 6)},${y(y2 - (y3 - y1) / 6)} ${r(x2)},${r(y2)}`;
  }
  return d;
}

export function EarningsChart({ data, months, format }: { data: { label: string; count: number }[]; months: number; format: (n: number) => string }) {
  const values = data.map((d) => d.count);
  const max = niceMax(Math.max(0, ...values));
  const n = Math.max(1, data.length - 1);
  // Inset the first and last month a little so their dots and labels aren't clipped.
  const xAt = (i: number) => 4 + (i / n) * 92;
  const pts: [number, number][] = values.map((v, i) => [(xAt(i) / 100) * W, H - (Math.max(0, v) / max) * H]);
  const line = smooth(pts);
  const area = line ? `${line} L${pts[pts.length - 1][0]},${H} L${pts[0][0]},${H} Z` : "";
  const peak = values.some((v) => v > 0) ? values.indexOf(Math.max(...values)) : -1;
  const total = values.reduce((a, b) => a + b, 0);

  return (
    <div className="card ern">
      <div className="ern-head">
        <span className="ern-ic">
          <Icon name="trendUp" size={16} />
        </span>
        <div className="ern-title">
          <h3>Earnings · last {months} months</h3>
          <p>{total > 0 ? `${format(total)} earned in this period.` : "Your payouts will show up here once collaborations are paid."}</p>
        </div>
        <Link href="/creator/wallet/invoices" className="ern-btn">
          Invoices <Icon name="chevronRight" size={12} />
        </Link>
      </div>

      <div className="ern-chart" role="img" aria-label="Monthly earnings">
        <div className="ern-y" aria-hidden>
          {Array.from({ length: STEPS + 1 }, (_, i) => (
            <span key={i} style={{ top: `${(i / STEPS) * 100}%` }}>
              {fmtNumber((max * (STEPS - i)) / STEPS)}
            </span>
          ))}
        </div>
        <div className="ern-plot">
          {Array.from({ length: STEPS + 1 }, (_, i) => (
            <i key={i} className="ern-grid" style={{ top: `${(i / STEPS) * 100}%` }} aria-hidden />
          ))}
          <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden>
            <defs>
              <linearGradient id="ern-fill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" className="ern-s-top" />
                <stop offset="100%" className="ern-s-bottom" />
              </linearGradient>
            </defs>
            {area && <path d={area} fill="url(#ern-fill)" />}
            {line && <path d={line} className="ern-line" vectorEffect="non-scaling-stroke" />}
          </svg>
          {pts.map(([x, y], i) => (
            <span key={data[i].label} className={`ern-dot${i === peak ? " is-peak" : ""}`} style={{ left: `${(x / W) * 100}%`, top: `${(y / H) * 100}%` }} title={`${data[i].label}: ${format(values[i])}`} />
          ))}
        </div>
        <div className="ern-x" aria-hidden>
          {data.map((d, i) => (
            <span key={d.label} style={{ left: `${xAt(i)}%` }}>
              {d.label}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}
