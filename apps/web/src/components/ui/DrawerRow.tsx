"use client";

import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Icon } from "@/components/icons/Icon";

/**
 * A table row that opens its full details in a panel sliding in from the
 * right. Clicks on links, buttons and form controls inside the row keep
 * working normally and don't open the panel.
 */
export function DrawerRow({
  title,
  sub,
  details,
  footer,
  badge,
  avatar,
  children,
  className,
}: {
  title: ReactNode;
  sub?: ReactNode;
  details: ReactNode;
  /** Pinned under the scrolling body (the decision / action area). */
  footer?: ReactNode;
  /** Status pill beside the close button. */
  badge?: ReactNode;
  /** Name to draw initials from, shown in a round badge before the title. */
  avatar?: string;
  children: ReactNode;
  className?: string;
}) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [open]);

  return (
    <>
      <tr
        className={`drw-row${open ? " is-open" : ""}${className ? ` ${className}` : ""}`}
        tabIndex={0}
        onClick={(e) => {
          if ((e.target as HTMLElement).closest("a, button, input, select, textarea, label, form")) return;
          setOpen(true);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter" && e.target === e.currentTarget) setOpen(true);
        }}
      >
        {children}
      </tr>
      {open &&
        createPortal(
          <div className="drw-overlay" onClick={(e) => e.target === e.currentTarget && setOpen(false)}>
            <aside className="drw-panel" role="dialog" aria-modal="true">
              <header className="drw-head">
                {avatar && <span className="drw-avatar">{initials(avatar)}</span>}
                <div className="drw-head-text">
                  <h3>{title}</h3>
                  {sub && <div className="drw-sub">{sub}</div>}
                </div>
                {badge}
                <button type="button" className="drw-close" onClick={() => setOpen(false)} aria-label="Close">
                  <Icon name="close" size={15} />
                </button>
              </header>
              <div className="drw-body">{details}</div>
              {footer && <footer className="drw-foot">{footer}</footer>}
            </aside>
          </div>,
          document.body,
        )}
    </>
  );
}

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join("") || "?";

/** Label / value rows for a details panel. Empty values are skipped. `grid` lays them out as small cards, two to a row. */
export function DetailList({ items, grid }: { items: { label: string; value: ReactNode }[]; grid?: boolean }) {
  return (
    <dl className={`drw-dl${grid ? " drw-dl-grid" : ""}`}>
      {items
        .filter((i) => i.value !== null && i.value !== undefined && i.value !== "")
        .map((i) => (
          <div key={i.label}>
            <dt>{i.label}</dt>
            <dd>{i.value}</dd>
          </div>
        ))}
    </dl>
  );
}

export function DetailSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="drw-section">
      <h4>{title}</h4>
      {children}
    </section>
  );
}
