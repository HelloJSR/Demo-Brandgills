import { pathFor } from "@/components/admin/AdminCharts";

// Charts for the Reports dashboard. Pure SVG / HTML render functions, so they
// work in Server Components (same approach as AdminCharts).

/** Two smooth lines over the same x-axis, each on its own scale (left axis for the first, right axis for the second). */
export function DualLineChart({
  labels,
  series,
  leftFormat = (n: number) => n.toLocaleString("en-IN"),
  rightFormat = (n: number) => n.toLocaleString("en-IN"),
  label,
}: {
  labels: string[];
  series: [{ label: string; color: string; values: number[] }, { label: string; color: string; values: number[] }];
  leftFormat?: (n: number) => string;
  rightFormat?: (n: number) => string;
  label: string;
}) {
  const PL = 54;
  const PR = 44;
  const PT = 12;
  const PB = 26;
  const W = 640;
  const H = 240;
  const pw = W - PL - PR;
  const ph = H - PT - PB;
  const maxA = Math.max(1, ...series[0].values);
  const maxB = Math.max(1, ...series[1].values);
  const steps = 4;
  const a = pathFor(series[0].values, pw, ph, 5);
  const b = pathFor(series[1].values, pw, ph, 5);
  const labelStep = Math.max(1, Math.ceil(labels.length / 8));
  const step = labels.length > 1 ? (pw - 10) / (labels.length - 1) : 0;

  return (
    <div className="rp-line">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label} preserveAspectRatio="xMidYMid meet">
        <defs>
          {series.map((s, i) => (
            <linearGradient key={i} id={`rp-fill-${i}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={s.color} stopOpacity={i === 0 ? 0.28 : 0.16} />
              <stop offset="100%" stopColor={s.color} stopOpacity="0" />
            </linearGradient>
          ))}
        </defs>
        {Array.from({ length: steps + 1 }, (_, i) => {
          const y = PT + (i * ph) / steps;
          return (
            <g key={i}>
              <line x1={PL} x2={W - PR} y1={y} y2={y} className="adm-gridline" />
              <text x={PL - 8} y={y + 4} textAnchor="end" className="rp-axis">
                {leftFormat((maxA * (steps - i)) / steps)}
              </text>
              <text x={W - PR + 8} y={y + 4} textAnchor="start" className="rp-axis">
                {rightFormat((maxB * (steps - i)) / steps)}
              </text>
            </g>
          );
        })}
        <g transform={`translate(${PL} ${PT})`}>
          <path d={b.area} fill="url(#rp-fill-1)" />
          <path d={a.area} fill="url(#rp-fill-0)" />
          <path d={b.line} fill="none" stroke={series[1].color} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
          <path d={a.line} fill="none" stroke={series[0].color} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
          {a.pts.length <= 40 &&
            a.pts.map(([x, y], i) => (
              <circle key={`a${i}`} cx={x} cy={y} r="2.8" fill={series[0].color}>
                <title>{`${labels[i]} · ${series[0].label}: ${leftFormat(series[0].values[i])}`}</title>
              </circle>
            ))}
          {b.pts.length <= 40 &&
            b.pts.map(([x, y], i) => (
              <circle key={`b${i}`} cx={x} cy={y} r="2.6" fill={series[1].color}>
                <title>{`${labels[i]} · ${series[1].label}: ${rightFormat(series[1].values[i])}`}</title>
              </circle>
            ))}
        </g>
        {labels.map((l, i) =>
          i % labelStep === 0 ? (
            <text key={i} x={PL + 5 + i * step} y={H - 6} textAnchor="middle" className="rp-axis">
              {l}
            </text>
          ) : null,
        )}
      </svg>
      <ul className="rp-legend">
        {series.map((s) => (
          <li key={s.label}>
            <span style={{ background: s.color }} /> {s.label}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Horizontal bars narrowing from the first stage to the last, with the count and the share of the first. */
export function FunnelBars({ rows }: { rows: { label: string; value: number; color: string }[] }) {
  const top = Math.max(1, rows[0]?.value ?? 0, ...rows.map((r) => r.value));
  if (rows.length === 0) return <div className="text-sm text-muted">No collaborations in this period.</div>;
  return (
    <ul className="rp-funnel">
      {rows.map((r) => (
        <li key={r.label}>
          <span className="rp-funnel-label">{r.label}</span>
          <div className="rp-funnel-bar">
            <i style={{ width: `${Math.max(4, (r.value / top) * 100)}%`, background: r.color }} />
          </div>
          <b>{r.value.toLocaleString("en-IN")}</b>
          <em>{Math.round((r.value / top) * 1000) / 10}%</em>
        </li>
      ))}
    </ul>
  );
}
