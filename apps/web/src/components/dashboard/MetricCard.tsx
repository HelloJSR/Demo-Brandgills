import { Icon, type IconName } from "@/components/icons/Icon";

export function MetricCard({
  label,
  value,
  icon,
  trend,
  note,
}: {
  label: string;
  value: string | number;
  icon: IconName;
  trend?: { label: string; up: boolean };
  /** Plain informational sub-line (e.g. "2 due soon") — for counts that
      aren't a performance trend and shouldn't get up/down styling. */
  note?: string;
}) {
  return (
    <div className="metric-card">
      <div className="m-top">
        <div className="m-title">
          <span className="m-icon-badge">
            <Icon name={icon} size={16} />
          </span>
          <span className="m-label">{label}</span>
        </div>
      </div>
      <div className="m-row">
        <div className="m-value">{value}</div>
        {trend ? (
          <span className={`m-trend ${trend.up ? "up" : "down"}`}>
            <Icon name={trend.up ? "trendUp" : "trendDown"} size={11} />
            {trend.label}
          </span>
        ) : (
          <span className="m-trend-neutral">{note || "Live overview"}</span>
        )}
      </div>
    </div>
  );
}
