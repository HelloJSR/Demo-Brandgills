import { PLATFORM_COLORS } from "@/lib/creator-stats";

const PLATFORM_ICON_FILES: Record<string, string> = {
  Instagram: "instagram.png",
  YouTube: "youtube.png",
  Facebook: "facebook.png",
  TikTok: "tiktok.png",
  LinkedIn: "linkedin.svg",
  X: "x.svg",
  Pinterest: "pinterest.svg",
  Snapchat: "snapchat-color.svg",
  Website: "website.svg",
};

/** Path of the platform's real logo, or null when there isn't one. */
export function platformIconSrc(name: string): string | null {
  const file = PLATFORM_ICON_FILES[name];
  return file ? `/icons/${file}` : null;
}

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
