"use client";

import { useEffect, useState } from "react";

function parts(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000));
  return { d: Math.floor(s / 86400), h: Math.floor((s % 86400) / 3600), m: Math.floor((s % 3600) / 60), s: s % 60 };
}

/**
 * Live countdown to a date. A date-only value (YYYY-MM-DD) counts down to the
 * end of that day in the viewer's time zone. Renders nothing on the server
 * (and on the first client paint) so the markup never mismatches.
 */
export function DeadlineCountdown({ to, label = "left", endedLabel = "Closed", compact = false }: { to: string; label?: string; endedLabel?: string; compact?: boolean }) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const first = setTimeout(tick, 0);
    const id = setInterval(tick, 1000);
    return () => {
      clearTimeout(first);
      clearInterval(id);
    };
  }, []);

  const target = /^\d{4}-\d{2}-\d{2}$/.test(to) ? new Date(`${to}T23:59:59`).getTime() : new Date(to).getTime();
  if (now === null || Number.isNaN(target)) return <span className="countdown placeholder" aria-hidden="true" />;
  const left = target - now;
  if (left <= 0) return <span className="countdown ended">{endedLabel}</span>;
  const p = parts(left);
  const urgent = left < 48 * 3600 * 1000;

  if (compact) {
    const text = p.d > 0 ? `${p.d}d ${p.h}h` : p.h > 0 ? `${p.h}h ${p.m}m` : `${p.m}m ${p.s}s`;
    return (
      <span className={`countdown compact${urgent ? " urgent" : ""}`}>
        {text} {label}
      </span>
    );
  }
  return (
    <span className={`countdown${urgent ? " urgent" : ""}`} role="timer">
      {[
        ["d", p.d],
        ["h", p.h],
        ["m", p.m],
        ["s", p.s],
      ].map(([u, v]) => (
        <span className="countdown-cell" key={u as string}>
          <b>{String(v).padStart(2, "0")}</b>
          <small>{u === "d" ? "days" : u === "h" ? "hrs" : u === "m" ? "min" : "sec"}</small>
        </span>
      ))}
    </span>
  );
}
