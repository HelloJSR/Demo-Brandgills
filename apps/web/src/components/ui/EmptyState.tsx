import { Icon, type IconName } from "@/components/icons/Icon";
import type { ReactNode } from "react";

export function EmptyState({
  icon = "info",
  title = "Nothing here yet",
  desc,
  compact,
  action,
}: {
  icon?: IconName;
  title?: string;
  desc?: string;
  compact?: boolean;
  action?: ReactNode;
}) {
  return (
    <div className={`empty-state${compact ? " compact" : ""}`}>
      <div className="es-icon">
        <Icon name={icon} size={26} />
      </div>
      <h3>{title}</h3>
      {desc && <p>{desc}</p>}
      {action}
    </div>
  );
}
