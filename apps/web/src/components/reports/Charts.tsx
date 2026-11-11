// Small SVG charts for the Reports pages. Server components: no JavaScript is sent.

const COLORS = ["var(--rp-1)", "var(--rp-2)", "var(--rp-3)", "var(--rp-4)", "var(--rp-5)", "var(--rp-6)"];

const short = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${(n / 1e3).toFixed(1)}K` : String(Math.round(n)));

/** Up to two series over the same labels; the second is scaled to the first so both shapes show. */
export function LineChart({ labels, series, height = 200 }: { labels: string[]; series: { name: string; values: number[]; color: string; fill?: boolean }[]; height?: number }) {
  const w = 640;
  const pl = 40;
  const pb = 22;
  const pt = 8;
  const max = Math.max(1, ...series[0].values);
  const x = (i: number) => pl + (i * (w - pl - 6)) / Math.max(1, labels.length - 1);
  const yOf = (v: number, m: number) => pt + (height - pt - pb) * (1 - v / Math.max(1, m));
  const step = Math.max(1, Math.ceil(labels.length / 7));
  return (
    <svg viewBox={`0 0 ${w} ${height}`} className="rp-svg" role="img" aria-label={series.map((s) => s.name).join(" and ")}>
      {[0, 1, 2, 3, 4].map((i) => {
        const yy = pt + ((height - pt - pb) * i) / 4;
        return (
          <g key={i}>
            <line x1={pl} x2={w} y1={yy} y2={yy} className="rp-gridline" />
            <text x={pl - 6} y={yy + 3} textAnchor="end">
              {short(max * (1 - i / 4))}
            </text>
          </g>
        );
      })}
      {labels.map((l, i) =>
        i % step === 0 ? (
          <text key={i} x={x(i)} y={height - 6} textAnchor="middle">
            {l}
          </text>
        ) : null,
      )}
      {series.map((s, si) => {
        const m = si === 0 ? max : Math.max(1, ...s.values);
        const pts = s.values.map((v, i) => `${x(i)},${yOf(v, m)}`).join(" ");
        return (
          <g key={s.name}>
            {s.fill && <polygon points={`${x(0)},${yOf(0, m)} ${pts} ${x(s.values.length - 1)},${yOf(0, m)}`} fill={s.color} opacity={0.1} />}
            <polyline points={pts} fill="none" stroke={s.color} strokeWidth={2.2} strokeLinejoin="round" strokeLinecap="round" />
          </g>
        );
      })}
    </svg>
  );
}

export function BarChart({ labels, values, highlight = -1, width = 640, height = 180 }: { labels: string[]; values: number[]; highlight?: number; width?: number; height?: number }) {
  const pl = 36;
  const pb = 22;
  const pt = 8;
  const max = Math.max(1, ...values);
  const bw = (width - pl) / Math.max(1, values.length);
  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="rp-svg" role="img">
      {[0, 1, 2, 3].map((i) => {
        const yy = pt + ((height - pt - pb) * i) / 3;
        return (
          <g key={i}>
            <line x1={pl} x2={width} y1={yy} y2={yy} className="rp-gridline" />
            <text x={pl - 6} y={yy + 3} textAnchor="end">
              {short(max * (1 - i / 3))}
            </text>
          </g>
        );
      })}
      {values.map((v, i) => {
        const bh = ((height - pt - pb) * v) / max;
        return (
          <g key={i}>
            <rect x={pl + i * bw + bw * 0.18} y={height - pb - bh} width={bw * 0.64} height={Math.max(1, bh)} rx={3} fill={i === highlight ? "var(--rp-2)" : "var(--rp-1)"} />
            <text x={pl + i * bw + bw / 2} y={height - 6} textAnchor="middle">
              {labels[i]}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

export function Donut({ parts, money }: { parts: { label: string; value: number }[]; money?: (n: number) => string }) {
  const total = parts.reduce((s, p) => s + p.value, 0);
  if (!total) return <p className="rp-none">No data for these filters.</p>;
  const r = 60;
  const r2 = 38;
  const P = (ang: number, rr: number) => `${70 + rr * Math.cos(ang)},${70 + rr * Math.sin(ang)}`;
  // Each slice's start and end angle, worked out before drawing.
  const ends = parts.reduce<number[]>((acc, p) => [...acc, (acc[acc.length - 1] ?? -Math.PI / 2) + (p.value / total) * Math.PI * 2], []);
  const full = parts.filter((x) => x.value > 0).length === 1;
  return (
    <div className="rp-donut">
      <svg viewBox="0 0 140 140" role="img">
        {parts.map((p, i) => {
          const a = i === 0 ? -Math.PI / 2 : ends[i - 1];
          const b = ends[i];
          const large = b - a > Math.PI ? 1 : 0;
          const d = full ? `M70,10 A60,60 0 1 1 69.99,10 L69.99,32 A38,38 0 1 0 70,32 Z` : `M${P(a, r)} A${r},${r} 0 ${large} 1 ${P(b, r)} L${P(b, r2)} A${r2},${r2} 0 ${large} 0 ${P(a, r2)} Z`;
          return p.value > 0 ? <path key={p.label} d={d} fill={COLORS[i % COLORS.length]} /> : null;
        })}
      </svg>
      <div className="rp-legend-list">
        {parts.map((p, i) => (
          <div key={p.label}>
            <i style={{ background: COLORS[i % COLORS.length] }} />
            <span>{p.label}</span>
            <b>{money ? money(p.value) : `${Math.round((p.value / total) * 100)}%`}</b>
          </div>
        ))}
      </div>
    </div>
  );
}

export function HBars({ rows, format }: { rows: { label: string; value: number }[]; format: (n: number) => string }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  if (!rows.length) return <p className="rp-none">No data for these filters.</p>;
  return (
    <div className="rp-hbars">
      {rows.map((r) => (
        <div key={r.label}>
          <span>{r.label}</span>
          <span className="rp-track">
            <i style={{ width: `${(r.value / max) * 100}%` }} />
          </span>
          <b>{format(r.value)}</b>
        </div>
      ))}
    </div>
  );
}
