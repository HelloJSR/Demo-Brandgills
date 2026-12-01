"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { isAgencyPath, toAgencyPath } from "@/lib/portal-path";

/** A short message at the bottom of the screen: `const [flash, flashEl] = useFlash();` */
export function useFlash(): [(text: string, tone?: "ok" | "bad") => void, ReactNode] {
  const [msg, setMsg] = useState<{ text: string; tone: "ok" | "bad" } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const flash = useCallback((text: string, tone: "ok" | "bad" = "ok") => {
    setMsg({ text, tone });
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setMsg(null), tone === "bad" ? 4500 : 2600);
  }, []);
  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);
  const el = msg ? (
    <div className={`wf-toast ${msg.tone}`} role="status">
      {msg.text}
    </div>
  ) : null;
  return [flash, el];
}

/** Brand links that also work when the Brand Portal is served at /agency/…. */
export function useWifiHref() {
  const agency = isAgencyPath(usePathname() ?? "");
  return (path: string) => (agency ? toAgencyPath(path) : path);
}
