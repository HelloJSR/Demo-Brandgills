// Lightweight, dependency-free SVG charts for the Admin Dashboard. Pure
// render functions (no hooks), so they work in Server Components.

function pathFor(values: number[], w: number, h: number, pad = 4) {
  const max = Math.max(1, ...values);
  const step = values.length > 1 ? (w - pad * 2) / (values.length - 1) : 0;
  const pts = values.map((v, i) => [pad + i * step, h - pad - (v / max) * (h - pad * 2)] as const);
  const line = pts.map(([x, y], i) => `${i === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
  const area = `${line} L${pts[pts.length - 1][0].toFixed(1)},${h} L${pts[0][0].toFixed(1)},${h} Z`;
  return { line, area, pts };
}

/** Tiny trend line for a KPI card. */
export function Sparkline({ values, id }: { values: number[]; id: string }) {
  if (values.length < 2) return null;
  const { line, area } = pathFor(values, 120, 36, 3);
  return (
    <svg className="adm-spark" viewBox="0 0 120 36" preserveAspectRatio="none" aria-hidden="true">
      <defs>
        <linearGradient id={`spark-${id}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="var(--adm-accent)" stopOpacity="0.28" />
          <stop offset="100%" stopColor="var(--adm-accent)" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={area} fill={`url(#spark-${id})`} />
      <path d={line} fill="none" stroke="var(--adm-accent)" strokeWidth="1.8" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

/** Daily series as a smooth-ish area chart with gridlines and day labels. */
export function AreaChart({ data, label }: { data: { label: string; count: number }[]; label: string }) {
  const values = data.map((d) => d.count);
  const max = Math.max(1, ...values);
  const W = 640;
  const H = 200;
  const { line, area, pts } = pathFor(values, W, H, 8);
  const gridSteps = 4;

  return (
    <div className="adm-area" role="img" aria-label={label}>
      <div className="adm-area-y">
        {Array.from({ length: gridSteps + 1 }, (_, i) => (
          <span key={i}>{Math.round((max * (gridSteps - i)) / gridSteps)}</span>
        ))}
      </div>
      <div className="adm-area-plot">
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
          <defs>
            <linearGradient id="adm-area-fill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--adm-accent)" stopOpacity="0.32" />
              <stop offset="100%" stopColor="var(--adm-accent)" stopOpacity="0" />
            </linearGradient>
            <linearGradient id="adm-area-stroke" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="var(--adm-ai-1)" />
              <stop offset="100%" stopColor="var(--adm-accent)" />
            </linearGradient>
          </defs>
          {Array.from({ length: gridSteps + 1 }, (_, i) => (
            <line key={i} x1="0" x2={W} y1={8 + (i * (H - 16)) / gridSteps} y2={8 + (i * (H - 16)) / gridSteps} className="adm-gridline" />
          ))}
          <path d={area} fill="url(#adm-area-fill)" />
          <path d={line} fill="none" stroke="url(#adm-area-stroke)" strokeWidth="2.5" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
          {pts.map(([x, y], i) => (
            <circle key={i} cx={x} cy={y} r="3" className="adm-dot" vectorEffect="non-scaling-stroke">
              <title>{`${data[i].label}: ${data[i].count}`}</title>
            </circle>
          ))}
        </svg>
        <div className="adm-area-x">
          {data.map((d, i) => (
            <span key={d.label} className={i % 2 === 1 ? "odd" : undefined}>
              {d.label.split(" ")[0]}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}

/** Ring chart with a centre total; segments are drawn with stroke dashes. */
export function Donut({
  segments,
  centerLabel,
}: {
  segments: { label: string; value: number; color: string }[];
  centerLabel: string;
}) {
  const total = segments.reduce((s, x) => s + x.value, 0);
  const R = 42;
  const C = 2 * Math.PI * R;
  let offset = 0;

  return (
    <div className="adm-donut">
      <div className="adm-donut-ring">
        <svg viewBox="0 0 100 100" aria-hidden="true">
          <circle cx="50" cy="50" r={R} className="adm-donut-track" />
          {total > 0 &&
            segments.map((s) => {
              const len = (s.value / total) * C;
              const el = (
                <circle
                  key={s.label}
                  cx="50"
                  cy="50"
                  r={R}
                  fill="none"
                  stroke={s.color}
                  strokeWidth="11"
                  strokeDasharray={`${Math.max(0, len - 1.5)} ${C}`}
                  strokeDashoffset={-offset}
                  transform="rotate(-90 50 50)"
                  strokeLinecap="round"
                />
              );
              offset += len;
              return el;
            })}
        </svg>
        <div className="adm-donut-center">
          <b>{total.toLocaleString("en-IN")}</b>
          <span>{centerLabel}</span>
        </div>
      </div>
      <ul className="adm-donut-legend">
        {segments.map((s) => (
          <li key={s.label}>
            <span className="swatch" style={{ background: s.color }} />
            <span className="lbl">{s.label}</span>
            <b>{s.value.toLocaleString("en-IN")}</b>
            <span className="pct">{total ? Math.round((s.value / total) * 100) : 0}%</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
