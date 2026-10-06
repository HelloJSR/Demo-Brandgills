"use client";

import { useCallback, useMemo, useSyncExternalStore, type ReactNode } from "react";
import Link from "next/link";
import { Icon } from "@/components/icons/Icon";
import { plainText } from "@/lib/markdown-lite";

// The collaboration card shared by Find Collaborations, My Collaborations
// and Deliverables: cover image, brand row (logo · name · approved tick),
// niche/type chips, title + short brief, money and days-left line, format /
// platform tags, then a gold "View Details" pill and one icon action.

export interface CollabCardProps {
  href: string;
  coverUrl: string | null;
  /** The brand — or, on a brand's own boards, the creator — the card is with. */
  brand: { name: string; logoUrl: string | null; verified?: boolean; locked?: boolean };
  /** Small pills under the brand row (niche, collaboration type). */
  chips?: (string | null | undefined)[];
  title: string;
  description?: string | null;
  /** e.g. "₹12,000" — shown with the coin icon. */
  money?: string | null;
  /** Deadline the days-left counter runs to. */
  deadline?: string | null;
  /** Text instead of the days-left counter (e.g. finished work). */
  timeText?: string | null;
  /** Format / platform tags (Reel, Instagram, YouTube…). */
  tags?: { label: string; done?: boolean }[];
  /** Over the cover, top-left (status) and top-right (fit, alerts). */
  coverStart?: ReactNode;
  coverEnd?: ReactNode;
  /** Extra block between the text and the money line (progress bar…). */
  extra?: ReactNode;
  /** The gold pill; defaults to "View Details" → href. */
  action?: ReactNode;
  /** The round icon button at the bottom right (save, details…). */
  aside?: ReactNode;
  highlight?: boolean;
}

/** Whole days until `iso`, as the card shows it. */
export function daysLeftLabel(iso: string | null | undefined, ended = "Ended"): string | null {
  if (!iso) return null;
  const ms = new Date(iso).getTime() - Date.now();
  if (Number.isNaN(ms)) return null;
  if (ms < 0) return ended;
  const days = Math.floor(ms / 86_400_000);
  if (days === 0) return "Last day";
  return days === 1 ? "1 Day" : `${days} Days`;
}

export function CollabCard({
  href,
  coverUrl,
  brand,
  chips = [],
  title,
  description,
  money,
  deadline,
  timeText,
  tags = [],
  coverStart,
  coverEnd,
  extra,
  action,
  aside,
  highlight,
}: CollabCardProps) {
  // Every card keeps the same rows in the same order, whatever the data —
  // a missing field shows a muted placeholder instead of collapsing, so a
  // sparse brief lines up with a complete one in the grid.
  const time = timeText ?? daysLeftLabel(deadline);
  const shownChips = chips.filter((c): c is string => !!c);
  const shownTags = tags.slice(0, 3);
  return (
    <article className={`cc${highlight ? " is-highlight" : ""}`}>
      <Link
        href={href}
        className={`cc-cover${coverUrl ? " banner-fit" : " is-empty"}`}
        style={coverUrl ? { ["--banner" as string]: `url('${coverUrl}')` } : undefined}
        aria-label={title}
      >
        {!coverUrl && (
          <span className="cc-cover-empty">
            <Icon name="image" size={22} />
            No cover image
          </span>
        )}
        {(coverStart || coverEnd) && (
          <span className="cc-cover-badges">
            <span>{coverStart}</span>
            <span>{coverEnd}</span>
          </span>
        )}
      </Link>

      <div className="cc-body">
        <div className="cc-brand">
          <span className="cc-logo" style={brand.logoUrl ? { backgroundImage: `url('${brand.logoUrl}')` } : undefined}>
            {!brand.logoUrl && <Icon name={brand.locked ? "lock" : "brands"} size={16} />}
          </span>
          <span className={`cc-brand-name${brand.locked ? " is-locked" : ""}`}>{brand.name}</span>
          {brand.verified && <VerifiedTick />}
        </div>

        <div className="cc-chips">
          {shownChips.length ? shownChips.map((c) => <span key={c}>{c}</span>) : <span className="is-empty">No category added yet</span>}
        </div>

        <h3 className="cc-title" title={title}>
          <Link href={href}>{title}</Link>
        </h3>
        <p className={`cc-desc${description?.trim() ? "" : " is-empty"}`}>{plainText(description).trim() || "No description added yet."}</p>

        {extra}

        <div className="cc-facts">
          <span className={money ? undefined : "is-empty"}>
            <Icon name="coin" size={17} /> {money || "Not set"}
          </span>
          <span className={time ? undefined : "is-empty"} suppressHydrationWarning>
            <Icon name="clock" size={16} /> {time || "No deadline"}
          </span>
        </div>

        <div className="cc-tags">
          {shownTags.length ? (
            shownTags.map((t, i) => (
              <span key={t.label + i} className={t.done ? "is-done" : undefined}>
                {t.done && <Icon name="check" size={10} />}
                {t.label}
              </span>
            ))
          ) : (
            <span className="is-empty">No formats added yet</span>
          )}
          {tags.length > 3 && <span className="cc-more">+{tags.length - 3}</span>}
        </div>

        <div className="cc-foot">
          {action ?? (
            <Link href={href} className="cc-btn">
              View Details <Icon name="arrowRight" size={14} />
            </Link>
          )}
          {aside}
        </div>
      </div>
    </article>
  );
}

function VerifiedTick() {
  return (
    <span className="cc-verified" title="Verified by BrandGills" aria-label="Verified by BrandGills">
      <svg viewBox="0 0 24 24" width="17" height="17" aria-hidden>
        <path
          fill="currentColor"
          d="M12 1.6l2.5 1.9 3.1-.2 1 3 2.6 1.7-.8 3 .8 3-2.6 1.7-1 3-3.1-.2L12 22.4l-2.5-1.9-3.1.2-1-3-2.6-1.7.8-3-.8-3 2.6-1.7 1-3 3.1.2z"
        />
        <path d="M8 12.2l2.7 2.7L16.2 9.4" fill="none" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </span>
  );
}

// Hearted collaborations live in this browser only (localStorage), read as
// an external store so every card and the "Saved" tab stay in sync. When
// storage is blocked the hearts still work for the visit, from memory.
const SAVED_KEY = "bg.savedCollabs.v1";
const savedListeners = new Set<() => void>();
let savedMemory = "[]";

function readSaved(): string {
  try {
    return window.localStorage.getItem(SAVED_KEY) ?? savedMemory;
  } catch {
    return savedMemory;
  }
}
function subscribeSaved(cb: () => void) {
  savedListeners.add(cb);
  window.addEventListener("storage", cb);
  return () => {
    savedListeners.delete(cb);
    window.removeEventListener("storage", cb);
  };
}

export function useSavedCollabs() {
  const raw = useSyncExternalStore(subscribeSaved, readSaved, () => "[]");
  const saved = useMemo(() => {
    try {
      const ids: unknown = JSON.parse(raw);
      return new Set(Array.isArray(ids) ? ids.filter((x): x is string => typeof x === "string") : []);
    } catch {
      return new Set<string>();
    }
  }, [raw]);
  const toggle = useCallback(
    (id: string) => {
      const next = new Set(saved);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      savedMemory = JSON.stringify([...next]);
      try {
        window.localStorage.setItem(SAVED_KEY, savedMemory);
      } catch {
        // Not persisted — the in-memory copy still updates this visit.
      }
      savedListeners.forEach((l) => l());
    },
    [saved],
  );
  return { saved, toggle };
}

/** SaveHeart wired to the saved store itself — for server-rendered grids. */
export function SavedHeart({ id, label }: { id: string; label: string }) {
  const { saved, toggle } = useSavedCollabs();
  return <SaveHeart on={saved.has(id)} onToggle={() => toggle(id)} label={label} />;
}

export function SaveHeart({ on, onToggle, label }: { on: boolean; onToggle: () => void; label: string }) {
  return (
    <button type="button" className={`cc-icon-btn${on ? " is-on" : ""}`} onClick={onToggle} aria-pressed={on} aria-label={on ? `Remove ${label} from saved` : `Save ${label}`} title={on ? "Saved" : "Save"}>
      <Icon name="heart" size={18} />
    </button>
  );
}
