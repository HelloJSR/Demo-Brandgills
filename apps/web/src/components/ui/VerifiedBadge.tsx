// The one "verified" tick used across BrandGills: a blue scalloped badge with
// a white check (the familiar social-app style). Same colours in light and
// dark mode, so it reads the same on any card.

/** Rosette outline: a circle with 8 soft scallops, precomputed (stable for SSR). */
const ROSETTE = (() => {
  const steps = 96;
  const pts: string[] = [];
  for (let i = 0; i < steps; i++) {
    const t = (i / steps) * Math.PI * 2;
    const r = 10.6 + 0.9 * Math.cos(8 * t);
    pts.push(`${(12 + r * Math.sin(t)).toFixed(2)},${(12 - r * Math.cos(t)).toFixed(2)}`);
  }
  return `M${pts.join("L")}Z`;
})();

export function VerifiedBadge({ size = 16, title = "Verified", className }: { size?: number; title?: string; className?: string }) {
  return (
    <svg className={`vbadge${className ? ` ${className}` : ""}`} width={size} height={size} viewBox="0 0 24 24" role="img" aria-label={title}>
      <title>{title}</title>
      <path d={ROSETTE} fill="#0095f6" />
      <path d="M7.7 12.4l2.9 2.9 5.8-6.1" fill="none" stroke="#fff" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
