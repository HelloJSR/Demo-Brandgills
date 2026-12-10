"use client";

import { useEffect, useRef, useState } from "react";
import { Icon, type IconName } from "@/components/icons/Icon";

export interface SelectOption {
  label: string;
  value: string;
}

/** Lists longer than this get a search box at the top of the dropdown. */
const SEARCH_FROM = 12;

export function CustomSelect({
  value,
  onChange,
  options,
  ariaLabel,
  icon,
  searchable,
}: {
  value: string;
  onChange: (value: string) => void;
  options: SelectOption[];
  ariaLabel?: string;
  /** Optional leading icon in the trigger, before the selected label. */
  icon?: IconName;
  /** Search box in the dropdown. Defaults to on for long lists. */
  searchable?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const rootRef = useRef<HTMLDivElement>(null);
  const selected = options.find((o) => o.value === value) ?? options[0];
  const withSearch = searchable ?? options.length > SEARCH_FROM;
  const q = query.trim().toLowerCase();
  const shown = withSearch && q ? options.filter((o) => o.label.toLowerCase().includes(q)) : options;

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

  // A long list opens at the chosen option (e.g. 10:00 am), not at the top.
  const popRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const pop = popRef.current;
    const sel = pop?.querySelector<HTMLElement>(".custom-select-option.selected");
    if (!pop || !sel) return;
    const box = sel.closest<HTMLElement>(".loc-filter-list") ?? pop;
    const top = sel.offsetTop - (box === pop ? 0 : box.offsetTop);
    box.scrollTop = Math.max(0, top - (box.clientHeight - sel.offsetHeight) / 2);
  }, [open]);

  const items = shown.map((o) => (
    <button
      type="button"
      key={o.value}
      className={`custom-select-option${o.value === value ? " selected" : ""}`}
      onClick={() => {
        onChange(o.value);
        setOpen(false);
      }}
    >
      {o.label}
    </button>
  ));

  return (
    <div className="custom-select" ref={rootRef}>
      <button
        type="button"
        className="custom-select-trigger"
        onClick={() => {
          setQuery("");
          setOpen((o) => !o);
        }}
        aria-label={ariaLabel}
        aria-expanded={open}
      >
        {icon && <Icon name={icon} size={13} />}
        <span>{selected?.label ?? ""}</span>
        <Icon name="chevronDown" size={13} />
      </button>
      {open && (
        <div ref={popRef} className={`custom-select-popover${withSearch ? " loc-filter-popover cs-searchable" : ""}`}>
          {withSearch ? (
            <>
              <label className="loc-filter-search">
                <Icon name="search" size={13} />
                <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search" aria-label={`Search ${ariaLabel ?? "options"}`} autoFocus />
              </label>
              <div className="loc-filter-list">
                {items}
                {shown.length === 0 && <div className="loc-filter-empty">No match</div>}
              </div>
            </>
          ) : (
            items
          )}
        </div>
      )}
    </div>
  );
}
