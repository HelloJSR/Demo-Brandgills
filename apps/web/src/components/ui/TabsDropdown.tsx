"use client";

import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/icons/Icon";

// A row of status tabs folded into one dropdown button. It is built like the
// other filter dropdowns of the page (Platforms, Niches, Sort), so it sits in
// the bar as one more neat button; the chosen name and its count show on the
// button, and the open list shows every option with its count.

export interface DropdownOption<K extends string> {
  key: K;
  label: string;
  count: number;
}

export function TabsDropdown<K extends string>({ options, value, onChange, ariaLabel }: { options: DropdownOption<K>[]; value: K; onChange: (key: K) => void; ariaLabel: string }) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const current = options.find((o) => o.key === value) ?? options[0];

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => !rootRef.current?.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div className="custom-select plat-filter tdd" ref={rootRef}>
      <button type="button" className="custom-select-trigger" aria-label={ariaLabel} aria-haspopup="listbox" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <Icon name="filter" size={13} />
        <span>{current?.label}</span>
        <span className="tdd-count">{current?.count}</span>
        <Icon name="chevronDown" size={13} />
      </button>
      {open && (
        <div className="custom-select-popover" role="listbox" aria-label={ariaLabel}>
          {options.map((o) => (
            <button
              type="button"
              role="option"
              aria-selected={o.key === value}
              key={o.key}
              className={`custom-select-option plat-filter-option${o.key === value ? " selected" : ""}`}
              onClick={() => {
                onChange(o.key);
                setOpen(false);
              }}
            >
              <span>{o.label}</span>
              <span className="tdd-count">{o.count}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
