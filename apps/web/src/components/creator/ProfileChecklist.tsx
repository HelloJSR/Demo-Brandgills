"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Icon, type IconName } from "@/components/icons/Icon";

export interface SetupItem {
  key: string;
  label: string;
  hint: string;
  href: string;
  cta: string;
  icon: IconName;
}

const STORE_PREFIX = "bg_setup_dismissed:";
const VISIBLE_AT_FIRST = 3;

/**
 * Compact "profile setup" bars at the top of the dashboard, one under another
 * (Gmail-style): what's still left to do. Each can be closed with the cross,
 * but only for the current login — dismissals are keyed to the sign-in
 * session, so anything still pending comes back the next time they log in.
 */
export function ProfileSetupBar({ items, pct, sessionKey }: { items: SetupItem[]; pct: number; sessionKey: string }) {
  const storeKey = `${STORE_PREFIX}${sessionKey}`;
  // null until the browser's saved dismissals have been read.
  const [dismissed, setDismissed] = useState<string[] | null>(null);
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    try {
      // Forget dismissals made in earlier logins.
      for (let i = localStorage.length - 1; i >= 0; i--) {
        const k = localStorage.key(i);
        if (k && k.startsWith(STORE_PREFIX) && k !== storeKey) localStorage.removeItem(k);
      }
      setDismissed(JSON.parse(localStorage.getItem(storeKey) ?? "[]") as string[]);
    } catch {
      setDismissed([]);
    }
  }, [storeKey]);

  if (dismissed === null) return null;
  const pending = items.filter((i) => !dismissed.includes(i.key));
  if (pending.length === 0) return null;
  const shown = expanded ? pending : pending.slice(0, VISIBLE_AT_FIRST);
  const more = pending.length - shown.length;

  function dismiss(key: string) {
    const next = [...(dismissed ?? []), key];
    setDismissed(next);
    try {
      localStorage.setItem(storeKey, JSON.stringify(next));
    } catch {
      /* storage blocked — it just comes back on reload */
    }
  }

  const R = 9;
  const C = 2 * Math.PI * R;

  return (
    <section className="psb" aria-label="Finish setting up your profile">
      <div className="psb-head">
        <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="12" cy="12" r={R} fill="none" stroke="currentColor" strokeOpacity="0.18" strokeWidth="3" />
          <circle cx="12" cy="12" r={R} fill="none" stroke="var(--color-gold)" strokeWidth="3" strokeLinecap="round" strokeDasharray={`${(pct / 100) * C} ${C}`} transform="rotate(-90 12 12)" />
        </svg>
        <span>
          Profile setup <b>{pct}% complete</b>
        </span>
      </div>

      <ul className="psb-list">
        {shown.map((s) => (
          <li key={s.key} className="psb-row">
            <span className="psb-ic">
              <Icon name={s.icon} size={18} />
            </span>
            <div className="psb-text">
              <b>{s.label}</b>
              <small>{s.hint}</small>
            </div>
            <Link href={s.href} className="psb-cta">
              {s.cta}
            </Link>
            <button type="button" className="psb-x" aria-label={`Hide: ${s.label}`} title="Hide for now" onClick={() => dismiss(s.key)}>
              <Icon name="close" size={14} />
            </button>
          </li>
        ))}
      </ul>

      {(more > 0 || expanded) && pending.length > VISIBLE_AT_FIRST && (
        <button type="button" className="psb-more" onClick={() => setExpanded((v) => !v)} aria-expanded={expanded}>
          <Icon name="chevronDown" size={14} />
          {expanded ? "Show less" : `+${more} more`}
        </button>
      )}
    </section>
  );
}
