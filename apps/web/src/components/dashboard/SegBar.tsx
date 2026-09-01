const SEG_PALETTE = ["var(--color-gold)", "var(--color-success)", "var(--color-info)", "#b15fe0"];

export interface Segment {
  label: string;
  value: number;
  valueLabel: string;
  meta?: string;
  up?: boolean;
  color?: string;
}

export function SegBar({ segments }: { segments: Segment[] }) {
  const total = segments.reduce((s, x) => s + x.value, 0) || 1;
  return (
    <>
      <div className="seg-bar">
        {segments.map((s, i) => (
          <span
            key={s.label}
            style={{
              width: `${Math.max(1, (s.value / total) * 100)}%`,
              background: s.color || SEG_PALETTE[i % SEG_PALETTE.length],
            }}
          />
        ))}
      </div>
      <div className="seg-bar-legend">
        {segments.map((s, i) => (
          <div className="seg-bar-row" key={s.label}>
            <div className="sbr-label">
              <span className="sbr-dot" style={{ background: s.color || SEG_PALETTE[i % SEG_PALETTE.length] }} />
              {s.label}
            </div>
            <div className="sbr-right">
              <div className="sbr-value">{s.valueLabel}</div>
              {s.meta && <div className={`sbr-meta${s.up ? " up" : ""}`}>{s.meta}</div>}
            </div>
          </div>
        ))}
      </div>
    </>
  );
}
