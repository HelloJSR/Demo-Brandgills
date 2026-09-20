"use client";

import { useState } from "react";
import { PlatformBadge } from "@/components/creator/PlatformBadge";

const DEFAULT_VISIBLE = 2;

export function PlatformBadgesRow({ platforms }: { platforms: string[] }) {
  const [expanded, setExpanded] = useState(false);
  const hiddenCount = platforms.length - DEFAULT_VISIBLE;
  const visible = expanded || hiddenCount <= 0 ? platforms : platforms.slice(0, DEFAULT_VISIBLE);

  return (
    <>
      {visible.map((p) => (
        <PlatformBadge name={p} key={p} />
      ))}
      {!expanded && hiddenCount > 0 && (
        <button type="button" className="platform-badge platform-badge-more" title={`Show ${hiddenCount} more platform${hiddenCount === 1 ? "" : "s"}`} onClick={() => setExpanded(true)}>
          +{hiddenCount}
        </button>
      )}
    </>
  );
}
