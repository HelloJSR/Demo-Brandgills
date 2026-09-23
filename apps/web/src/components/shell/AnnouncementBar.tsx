"use client";

import { useSyncExternalStore } from "react";
import { Icon } from "@/components/icons/Icon";
import { AnnouncementCard, type AnnouncementCardData } from "@/components/announcements/AnnouncementCard";

export type ShellBanner = AnnouncementCardData & { id: string };

const DISMISSED_KEY = "bg-dismissed-announcements";
const listeners = new Set<() => void>();

// Dismissed ids live in localStorage. Read through useSyncExternalStore so
// the server render (nothing dismissed) and the client agree during
// hydration; the raw string is the snapshot so it stays referentially stable.
function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => listeners.delete(cb);
}
function getSnapshot(): string {
  try {
    return localStorage.getItem(DISMISSED_KEY) ?? "[]";
  } catch {
    return "[]";
  }
}
const getServerSnapshot = () => "[]";

function parse(raw: string): string[] {
  try {
    const v = JSON.parse(raw);
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

// Live admin announcements / maintenance notice at the top of a portal.
// Dismissals are remembered per browser; the maintenance notice can't be
// dismissed.
export function AnnouncementBar({ banners }: { banners: ShellBanner[] }) {
  const dismissed = parse(useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot));
  const visible = banners.filter((b) => b.id === "maintenance" || !dismissed.includes(b.id));
  if (visible.length === 0) return null;

  function dismiss(id: string) {
    try {
      localStorage.setItem(DISMISSED_KEY, JSON.stringify([...dismissed, id].slice(-50)));
    } catch {
      // storage unavailable — it just reappears next visit
    }
    listeners.forEach((l) => l());
  }

  return (
    <div className="announcement-stack">
      {visible.map((b) => (
        <AnnouncementCard
          key={b.id}
          a={b}
          compact
          topRight={
            b.id !== "maintenance" ? (
              <button type="button" className="announcement-close" onClick={() => dismiss(b.id)} aria-label="Dismiss">
                <Icon name="close" size={14} />
              </button>
            ) : undefined
          }
        />
      ))}
    </div>
  );
}
