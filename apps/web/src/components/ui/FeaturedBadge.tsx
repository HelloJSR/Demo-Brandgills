import { Icon } from "@/components/icons/Icon";

/** "Featured" pill (Admin → Featured), with the admin's position when there is one. */
export function FeaturedBadge({ rank, label = "Featured", className = "" }: { rank?: number | null; label?: string; className?: string }) {
  return (
    <span className={`feat-badge ${className}`.trim()} title={rank ? `${label} · position ${rank}` : label}>
      <Icon name="star" size={10} />
      {label}
      {rank ? <i>#{rank}</i> : null}
    </span>
  );
}
