"use client";

import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Icon } from "@/components/icons/Icon";

/**
 * A table row that opens its full details in a panel sliding in from the
 * left. Clicks on links, buttons and form controls inside the row keep
 * working normally and don't open the panel.
 */
export function DrawerRow({ title, sub, details, children, className }: { title: ReactNode; sub?: ReactNode; details: ReactNode; children: ReactNode; className?: string }) {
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
                <div>
                  <h3>{title}</h3>
                  {sub && <div className="drw-sub">{sub}</div>}
                </div>
                <button type="button" className="drw-close" onClick={() => setOpen(false)} aria-label="Close">
                  <Icon name="close" size={15} />
                </button>
              </header>
              <div className="drw-body">{details}</div>
            </aside>
          </div>,
          document.body,
        )}
    </>
  );
}

/** Label / value rows for a details panel. Empty values are skipped. */
export function DetailList({ items }: { items: { label: string; value: ReactNode }[] }) {
  return (
    <dl className="drw-dl">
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
