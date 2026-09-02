import { PLATFORM_COLORS } from "@/lib/creator-stats";

export function PlatformBadge({ name }: { name: string }) {
  return (
    <span className="platform-badge">
      <span className="pb-dot" style={{ background: PLATFORM_COLORS[name] ?? "#888" }} />
      {name}
    </span>
  );
}
