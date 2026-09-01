import { Icon, type IconName } from "@/components/icons/Icon";

export function MetricCard({
  label,
  value,
  icon,
  trend,
}: {
  label: string;
  value: string | number;
  icon: IconName;
  trend?: { label: string; up: boolean };
}) {
  return (
    <div className="metric-card">
      <div className="m-top">
        <div className="m-title">
          <Icon name={icon} size={15} />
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
          <span className="m-trend-neutral">Live overview</span>
        )}
      </div>
    </div>
  );
}
