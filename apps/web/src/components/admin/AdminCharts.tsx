// Lightweight, dependency-free SVG charts for the Admin Dashboard. Pure
// render functions (no hooks), so they work in Server Components.

/**
 * A smooth line through the points (monotone cubic — it follows the data and
 * never dips below the lowest or above the highest value between two points).
 */
export function pathFor(values: number[], w: number, h: number, pad = 4) {
  const max = Math.max(1, ...values);
  const step = values.length > 1 ? (w - pad * 2) / (values.length - 1) : 0;
  const pts = values.map((v, i) => [pad + i * step, h - pad - (v / max) * (h - pad * 2)] as const);
  if (pts.length < 3) {
    const line = pts.map(([x, y], i) => `${i === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
    const area = pts.length ? `${line} L${pts[pts.length - 1][0].toFixed(1)},${h} L${pts[0][0].toFixed(1)},${h} Z` : "";
    return { line, area, pts };
  }
  // Fritsch–Carlson slopes
  const n = pts.length;
  const dx = pts.slice(1).map((p, i) => p[0] - pts[i][0]);
  const dy = pts.slice(1).map((p, i) => p[1] - pts[i][1]);
  const m = dy.map((d, i) => d / dx[i]);
  const t: number[] = new Array(n);
  t[0] = m[0];
  t[n - 1] = m[n - 2];
  for (let i = 1; i < n - 1; i++) t[i] = m[i - 1] * m[i] <= 0 ? 0 : (m[i - 1] + m[i]) / 2;
  for (let i = 0; i < n - 1; i++) {
    if (m[i] === 0) {
      t[i] = 0;
      t[i + 1] = 0;
      continue;
    }
    const a = t[i] / m[i];
    const b = t[i + 1] / m[i];
    const s2 = a * a + b * b;
    if (s2 > 9) {
      const k = 3 / Math.sqrt(s2);
      t[i] = k * a * m[i];
      t[i + 1] = k * b * m[i];
    }
  }
  let line = `M${pts[0][0].toFixed(1)},${pts[0][1].toFixed(1)}`;
  for (let i = 0; i < n - 1; i++) {
    const c1x = pts[i][0] + dx[i] / 3;
    const c1y = pts[i][1] + (t[i] * dx[i]) / 3;
    const c2x = pts[i + 1][0] - dx[i] / 3;
    const c2y = pts[i + 1][1] - (t[i + 1] * dx[i]) / 3;
    line += ` C${c1x.toFixed(1)},${c1y.toFixed(1)} ${c2x.toFixed(1)},${c2y.toFixed(1)} ${pts[i + 1][0].toFixed(1)},${pts[i + 1][1].toFixed(1)}`;
  }
  const area = `${line} L${pts[n - 1][0].toFixed(1)},${h} L${pts[0][0].toFixed(1)},${h} Z`;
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

/** Grouped vertical bars (one bar per series per label), with a value axis. */
export function BarChart({
  data,
  series,
  label,
  format = (n: number) => n.toLocaleString("en-IN"),
}: {
  data: { label: string; values: number[] }[];
  series: { label: string; color: string }[];
  label: string;
  format?: (n: number) => string;
}) {
  const W = 640;
  const H = 210;
  const PAD = { top: 10, bottom: 4 };
  const max = Math.max(1, ...data.flatMap((d) => d.values));
  const plotH = H - PAD.top - PAD.bottom;
  const groupW = W / Math.max(1, data.length);
  const barW = Math.min(26, (groupW * 0.7) / series.length);
  const gridSteps = 4;
  // Show at most ~10 x-axis labels, however many buckets there are.
  const labelStep = Math.max(1, Math.ceil(data.length / 10));

  return (
    <div className="adm-bars" role="img" aria-label={label}>
      <div className="adm-area-y">
        {Array.from({ length: gridSteps + 1 }, (_, i) => (
          <span key={i}>{format((max * (gridSteps - i)) / gridSteps)}</span>
        ))}
      </div>
      <div className="adm-area-plot">
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
          {Array.from({ length: gridSteps + 1 }, (_, i) => (
            <line key={i} x1="0" x2={W} y1={PAD.top + (i * plotH) / gridSteps} y2={PAD.top + (i * plotH) / gridSteps} className="adm-gridline" />
          ))}
          {data.map((d, gi) =>
            d.values.map((v, si) => {
              const h = (v / max) * plotH;
              const x = gi * groupW + (groupW - barW * series.length) / 2 + si * barW;
              return (
                <rect key={`${gi}-${si}`} x={x} y={PAD.top + plotH - h} width={Math.max(1, barW - 2)} height={Math.max(0, h)} rx="2" fill={series[si].color}>
                  <title>{`${d.label} · ${series[si].label}: ${format(v)}`}</title>
                </rect>
              );
            }),
          )}
        </svg>
        <div className="adm-area-x">
          {data.map((d, i) => (
            <span key={`${d.label}-${i}`}>{i % labelStep === 0 ? d.label : ""}</span>
          ))}
        </div>
      </div>
      <ul className="adm-bars-legend">
        {series.map((s) => (
          <li key={s.label}>
            <span className="swatch" style={{ background: s.color }} /> {s.label}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Ranked horizontal bars — "who is biggest", with each bar scaled to the top row. */
export function HBarList({ rows, format = (n: number) => n.toLocaleString("en-IN") }: { rows: { label: string; value: number; note?: string; href?: string }[]; format?: (n: number) => string }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  if (rows.length === 0) return <div className="text-sm text-muted">Nothing to show yet.</div>;
  return (
    <ul className="adm-hbars">
      {rows.map((r) => (
        <li key={r.label}>
          <div className="adm-hbar-top">
            <span className="lbl">{r.href ? <a href={r.href}>{r.label}</a> : r.label}</span>
            <b>{format(r.value)}</b>
          </div>
          <div className="adm-hbar-track">
            <span style={{ width: `${Math.max(2, (r.value / max) * 100)}%` }} />
          </div>
          {r.note && <div className="text-xs text-muted">{r.note}</div>}
        </li>
      ))}
    </ul>
  );
}
