import { PLATFORM_COLORS } from "@/lib/creator-stats";

const PLATFORM_ICON_FILES: Record<string, string> = {
  Instagram: "instagram.png",
  YouTube: "youtube.png",
  Facebook: "facebook.png",
  TikTok: "tiktok.png",
};

export function PlatformBadge({ name, iconOnly }: { name: string; iconOnly?: boolean }) {
  const iconFile = PLATFORM_ICON_FILES[name];
  const icon = iconFile ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img className="platform-icon" src={`/icons/${iconFile}`} alt="" aria-hidden="true" crossOrigin="anonymous" />
  ) : (
    <span className="pb-dot" style={{ background: PLATFORM_COLORS[name] ?? "#888" }} />
  );

  if (iconOnly) return icon;

  return (
    <span className="platform-badge">
      {icon}
      {name}
    </span>
  );
}
