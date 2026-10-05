"use client";

import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/icons/Icon";
import { PlatformBadge } from "@/components/creator/PlatformBadge";

export function PlatformFilterDropdown({ options, selected, onChange }: { options: string[]; selected: string[]; onChange: (next: string[]) => void }) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function onClickOutside(e: MouseEvent) {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", onClickOutside);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onClickOutside);
      document.removeEventListener("keydown", onKey);
    };
  }, []);

  const label = selected.length === 0 ? "All platforms" : selected.length === 1 ? selected[0] : `${selected.length} platforms`;

  return (
    <div className="custom-select plat-filter" ref={rootRef}>
      <button type="button" className="custom-select-trigger" onClick={() => setOpen((o) => !o)} aria-label="Platforms" aria-expanded={open}>
        {selected.length === 1 ? <PlatformBadge name={selected[0]} iconOnly /> : <Icon name="social" size={13} />}
        <span>{label}</span>
        <Icon name="chevronDown" size={13} />
      </button>
      {open && (
        <div className="custom-select-popover">
          {options.map((p) => {
            const on = selected.includes(p);
            return (
              <button
                type="button"
                key={p}
                className={`custom-select-option plat-filter-option${on ? " selected" : ""}`}
                aria-pressed={on}
                onClick={() => onChange(on ? selected.filter((x) => x !== p) : [...selected, p])}
              >
                <PlatformBadge name={p} iconOnly />
                {p}
                {on && <Icon name="check" size={13} className="plat-filter-tick" />}
              </button>
            );
          })}
          {selected.length > 0 && (
            <button type="button" className="custom-select-option plat-filter-clear" onClick={() => onChange([])}>
              Clear selection
            </button>
          )}
        </div>
      )}
    </div>
  );
}
