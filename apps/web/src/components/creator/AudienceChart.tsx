import Link from "next/link";
import { Icon } from "@/components/icons/Icon";
import { fmtNumber } from "@/lib/format";

// Creator → Reports → "Audience · last 90 days": total followers by week as a
// smooth gold area curve, a growth pill and date labels. Pure render (no
// hooks), so it works in the server-rendered report.

const W = 640;
const H = 170;
const PAD = 10;

/** Smooth path through the points (Catmull-Rom → cubic Bézier). */
function smooth(pts: [number, number][]) {
  if (pts.length < 2) return "";
  const r = (n: number) => Math.round(n * 10) / 10;
  let d = `M${r(pts[0][0])},${r(pts[0][1])}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const [x0, y0] = pts[i - 1] ?? pts[i];
    const [x1, y1] = pts[i];
    const [x2, y2] = pts[i + 1];
    const [x3, y3] = pts[i + 2] ?? pts[i + 1];
    d += ` C${r(x1 + (x2 - x0) / 6)},${r(y1 + (y2 - y0) / 6)} ${r(x2 - (x3 - x1) / 6)},${r(y2 - (y3 - y1) / 6)} ${r(x2)},${r(y2)}`;
  }
  return d;
}

/** "15 Jul" → "Jul 15" */
const axisLabel = (l: string) => {
  const [day, mon] = l.split(" ");
  return mon ? `${mon} ${day}` : l;
};

export function AudienceChart({ data }: { data: { label: string; count: number }[] }) {
  const values = data.map((d) => d.count);
  const hasData = values.some((v) => v > 0);
  const known = values.filter((v) => v > 0);
  const growth = known.length > 1 && known[0] > 0 ? Math.round(((known[known.length - 1] - known[0]) / known[0]) * 1000) / 10 : null;

  // Scale between the lowest and highest week so growth is visible, with headroom.
  const lo = hasData ? Math.min(...known) : 0;
  const hi = hasData ? Math.max(...known) : 1;
  const span = hi - lo || Math.max(1, hi * 0.1);
  const min = Math.max(0, lo - span * 0.15);
  const max = hi + span * 0.25;
  const n = Math.max(1, data.length - 1);
  const pts: [number, number][] = values.map((v, i) => {
    const y = hasData ? H - PAD - ((Math.max(v, min) - min) / (max - min)) * (H - PAD * 2) : H - PAD;
    return [(i / n) * W, y];
  });
  const line = smooth(pts);
  const area = line ? `${line} L${W},${H} L0,${H} Z` : "";
  const last = pts[pts.length - 1];
  const step = data.length > 8 ? 2 : 1;

  return (
    <div className="card aud">
      <div className="aud-head">
        <span className="aud-ic">
          <Icon name="users" size={16} />
        </span>
        <div className="aud-title">
          <h3>Audience · last 90 days</h3>
          <p>{hasData ? `${fmtNumber(values[values.length - 1])} total followers across your connected accounts.` : "Follower history builds up as your connected accounts sync."}</p>
        </div>
        <div className="aud-side">
          <Link href="/creator/social" className="link text-sm">
            Social accounts
          </Link>
          {growth != null && (
            <span className={`aud-pill${growth < 0 ? " is-down" : ""}`}>
              {growth < 0 ? "↓" : "↑"} {growth > 0 ? "+" : ""}
              {growth}%
            </span>
          )}
        </div>
      </div>

      <div className="aud-plot" role="img" aria-label="Total followers by week">
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden>
          <defs>
            <linearGradient id="aud-fill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" className="aud-s-fill-top" />
              <stop offset="100%" className="aud-s-fill-bottom" />
            </linearGradient>
            <linearGradient id="aud-stroke" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" className="aud-s-stroke-a" />
              <stop offset="100%" className="aud-s-stroke-b" />
            </linearGradient>
          </defs>
          {area && <path d={area} fill="url(#aud-fill)" />}
          {line && <path d={line} fill="none" stroke="url(#aud-stroke)" strokeWidth="2.5" strokeLinecap="round" vectorEffect="non-scaling-stroke" />}
          {pts.map(([x], i) => (
            <rect key={i} x={Math.max(0, x - W / n / 2)} y="0" width={W / n} height={H} fill="transparent">
              <title>{`${axisLabel(data[i].label)}: ${fmtNumber(values[i])} followers`}</title>
            </rect>
          ))}
        </svg>
        {last && hasData && <span className="aud-dot" style={{ left: `${(last[0] / W) * 100}%`, top: `${(last[1] / H) * 100}%` }} aria-hidden />}
      </div>

      <div className="aud-x">
        {data.map((d, i) =>
          i % step === 0 || i === data.length - 1 ? (
            <span key={d.label} style={{ left: `${(i / n) * 100}%` }}>
              {axisLabel(d.label)}
            </span>
          ) : null,
        )}
      </div>
    </div>
  );
}
