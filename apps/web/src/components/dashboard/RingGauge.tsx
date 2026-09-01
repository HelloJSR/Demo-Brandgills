export function RingGauge({
  pct,
  color = "var(--color-gold)",
  label,
  sub,
  large,
  displayText,
}: {
  pct: number;
  color?: string;
  label: string;
  sub?: string;
  large?: boolean;
  displayText?: string;
}) {
  const clamped = Math.max(0, Math.min(100, Math.round(pct)));
  return (
    <div className="gauge-stat">
      <div
        className={`ring-gauge${large ? " ring-gauge-lg" : ""}`}
        style={{ ["--pct" as string]: clamped, ["--gcolor" as string]: color }}
      >
        <b>{displayText || `${clamped}%`}</b>
      </div>
      <div>
        <div className="gauge-label">{label}</div>
        {sub && <div className="gauge-sub">{sub}</div>}
      </div>
    </div>
  );
}
