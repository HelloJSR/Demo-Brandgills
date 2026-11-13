import Image from "next/image";

// The BrandGills AI logo. Both versions are rendered and CSS shows one:
// the white-text logo on dark backgrounds (dark mode), the black-text logo
// on light backgrounds (light mode). `tone` forces one for surfaces that are
// always dark (sign-in screens) or always light (printed invoices).

const FILES = {
  wordmark: { onDark: { src: "/brand/wordmark-light-text.png", w: 1052, h: 91 }, onLight: { src: "/brand/wordmark-dark-text.png", w: 1193, h: 103 } },
  full: { onDark: { src: "/brand/logo-light-text.png", w: 1063, h: 173 }, onLight: { src: "/brand/logo-dark-text.png", w: 1200, h: 179 } },
} as const;

export function BrandLogo({
  kind = "wordmark",
  tone = "auto",
  className = "",
  priority,
}: {
  /** wordmark = "BRANDGILLS AI"; full = with the "AI-Powered Marketing Platform" line. */
  kind?: "wordmark" | "full";
  tone?: "auto" | "onDark" | "onLight";
  className?: string;
  priority?: boolean;
}) {
  const f = FILES[kind];
  return (
    <span className={`bg-logo tone-${tone} ${className}`.trim()}>
      {/* Served as the plain file (no image resizing service), so it always shows, phones included. */}
      <Image className="for-dark" src={f.onDark.src} width={f.onDark.w} height={f.onDark.h} alt="BrandGills AI" priority={priority} unoptimized />
      <Image className="for-light" src={f.onLight.src} width={f.onLight.w} height={f.onLight.h} alt="BrandGills AI" priority={priority} unoptimized />
    </span>
  );
}
