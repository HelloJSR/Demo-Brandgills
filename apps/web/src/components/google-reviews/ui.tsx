"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { isAgencyPath, toAgencyPath } from "@/lib/portal-path";

/** A short message at the bottom of the screen: `const [flash, flashEl] = useGrFlash();` */
export function useGrFlash(): [(text: string, tone?: "ok" | "bad") => void, ReactNode] {
  const [msg, setMsg] = useState<{ text: string; tone: "ok" | "bad" } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const flash = useCallback((text: string, tone: "ok" | "bad" = "ok") => {
    setMsg({ text, tone });
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setMsg(null), tone === "bad" ? 5000 : 2600);
  }, []);
  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);
  const el = msg ? (
    <div className={`gr-toast ${msg.tone}`} role="status">
      {msg.text}
    </div>
  ) : null;
  return [flash, el];
}

/** Brand links that also work when the Brand Portal is served at /agency/…. */
export function useGrHref() {
  const agency = isAgencyPath(usePathname() ?? "");
  return (path: string) => (agency ? toAgencyPath(path) : path);
}

export function Stars({ n, size = 14 }: { n: number; size?: number }) {
  return (
    <span className="gr-stars" aria-label={`${n} out of 5 stars`} style={{ fontSize: size }}>
      {[1, 2, 3, 4, 5].map((i) => (
        <i key={i} className={i <= Math.round(n) ? "on" : ""}>
          ★
        </i>
      ))}
    </span>
  );
}

export function GrSwitch({ on, onChange, label, disabled }: { on: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return <button type="button" role="switch" aria-checked={on} aria-label={label} disabled={disabled} className={`gr-switch${on ? " on" : ""}`} onClick={() => onChange(!on)} />;
}

export function Avatar({ name, photo }: { name: string | null; photo?: string | null }) {
  const letters = (name ?? "?")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");
  return photo ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img className="gr-av" src={photo} alt="" referrerPolicy="no-referrer" />
  ) : (
    <span className="gr-av">{letters || "?"}</span>
  );
}

/** "**bold**" markers → <b>. */
export function Bolded({ text }: { text: string }) {
  return (
    <>
      {text.split(/\*\*(.+?)\*\*/g).map((part, i) => (i % 2 ? <b key={i}>{part}</b> : <span key={i}>{part}</span>))}
    </>
  );
}
