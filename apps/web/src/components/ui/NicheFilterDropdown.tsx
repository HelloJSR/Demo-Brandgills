"use client";

import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/icons/Icon";

// "All niches" as a multi-select: tick as many niches as you like, search the
// long list, clear in one tap. Same look as the Platforms dropdown.

export function NicheFilterDropdown({ options, selected, onChange }: { options: string[]; selected: string[]; onChange: (next: string[]) => void }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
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

  const label = selected.length === 0 ? "All niches" : selected.length === 1 ? selected[0] : `${selected.length} niches`;
  const q = query.trim().toLowerCase();
  const shown = options.filter((o) => !q || o.toLowerCase().includes(q));

  return (
    <div className="custom-select niche-filter" ref={rootRef}>
      <button type="button" className="custom-select-trigger" onClick={() => setOpen((o) => !o)} aria-label="Niches" aria-expanded={open}>
        <span>{label}</span>
        {selected.length > 1 && <em className="niche-count">{selected.length}</em>}
        <Icon name="chevronDown" size={13} />
      </button>
      {open && (
        <div className="custom-select-popover niche-popover">
          <label className="niche-search">
            <Icon name="search" size={13} />
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search niches…" aria-label="Search niches" autoFocus />
          </label>
          {shown.length === 0 && <div className="niche-none">No niche matches &ldquo;{query}&rdquo;</div>}
          {shown.map((o) => {
            const on = selected.includes(o);
            return (
              <button
                type="button"
                key={o}
                className={`custom-select-option plat-filter-option${on ? " selected" : ""}`}
                aria-pressed={on}
                onClick={() => onChange(on ? selected.filter((x) => x !== o) : [...selected, o])}
              >
                <span>{o}</span>
                {on && <Icon name="check" size={13} className="plat-filter-tick" />}
              </button>
            );
          })}
          {selected.length > 0 && (
            <button type="button" className="custom-select-option plat-filter-clear" onClick={() => onChange([])}>
              Clear selection ({selected.length})
            </button>
          )}
        </div>
      )}
    </div>
  );
}
