"use client";

import { useMemo, useSyncExternalStore } from "react";
import Link from "next/link";
import { Icon, type IconName } from "@/components/icons/Icon";
import { useWifiHref } from "@/components/wifi/useFlash";

export interface InsightTip {
  id: string;
  tone: "warn" | "up" | "info";
  icon: IconName;
  kicker: string;
  /** Text parts; the ones marked `em` are shown in gold. */
  text: { t: string; em?: boolean }[];
  actions: { label: string; href: string }[];
}

const KEY = "bg-wifi-hidden-tips";
const EVT = "bg-wifi-tips";
function readHidden(): string {
  try {
    return localStorage.getItem(KEY) || "[]";
  } catch {
    return "[]";
  }
}
function subscribe(cb: () => void) {
  window.addEventListener(EVT, cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener(EVT, cb);
    window.removeEventListener("storage", cb);
  };
}

/** The dashboard tips: worked out from the brand's own data on every visit. A tip can be hidden on this device. */
export function WifiInsights({ tips }: { tips: InsightTip[] }) {
  const href = useWifiHref();
  const raw = useSyncExternalStore(subscribe, readHidden, () => "[]");
  const hidden = useMemo<string[]>(() => {
    try {
      const list = JSON.parse(raw);
      return Array.isArray(list) ? list.filter((x) => typeof x === "string") : [];
    } catch {
      return [];
    }
  }, [raw]);
  const save = (next: string[]) => {
    try {
      localStorage.setItem(KEY, JSON.stringify(next.slice(-40)));
    } catch {
      /* private window: nothing remembered */
    }
    window.dispatchEvent(new Event(EVT));
  };

  const shown = tips.filter((t) => !hidden.includes(t.id)).slice(0, 3);
  if (!tips.length) return null;
  if (!shown.length) {
    return (
      <div className="wf-ins-empty mb-16">
        All caught up. New tips appear here when something changes.{" "}
        <button type="button" onClick={() => save(hidden.filter((h) => !tips.some((t) => t.id === h)))}>
          Show the tips again
        </button>
      </div>
    );
  }
  return (
    <div className="wf-ins mb-16">
      {shown.map((t) => (
        <div className={`wf-ins-card ${t.tone}`} key={t.id}>
          <span className="wf-tile">
            <Icon name={t.icon} size={17} />
          </span>
          <span className="wf-ins-k">{t.kicker}</span>
          <b>
            {t.text.map((p, i) => (p.em ? <em key={i}>{p.t}</em> : <span key={i}>{p.t}</span>))}
          </b>
          <div className="wf-ins-acts">
            {t.actions.map((a, i) =>
              a.href.startsWith("#") ? (
                <a key={a.label} href={a.href} className={`btn btn-sm ${i ? "btn-secondary" : "btn-primary"}`}>
                  {a.label}
                </a>
              ) : (
                <Link key={a.label} href={href(a.href)} className={`btn btn-sm ${i ? "btn-secondary" : "btn-primary"}`}>
                  {a.label}
                </Link>
              ),
            )}
          </div>
          <button type="button" className="wf-ins-x" aria-label="Hide this tip" onClick={() => save([...hidden, t.id])}>
            <Icon name="close" size={13} />
          </button>
        </div>
      ))}
    </div>
  );
}
