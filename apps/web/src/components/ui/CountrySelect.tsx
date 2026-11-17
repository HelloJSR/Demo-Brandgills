"use client";

import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { Icon } from "@/components/icons/Icon";
import { COUNTRY_OPTIONS, DIAL_CODES } from "@/lib/currency";
import { uiZoom } from "@/lib/ui-zoom";

// Searchable country picker that always opens BELOW the field (a native
// <select> flips upward near the bottom of the screen and can't be styled).
// Submits the ISO code under `name` like a normal form field.
export function CountrySelect({
  id,
  name,
  value,
  onChange,
  required,
  placeholder = "Select your country",
}: {
  id: string;
  name: string;
  value: string;
  onChange: (code: string) => void;
  required?: boolean;
  placeholder?: string;
}) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const [maxHeight, setMaxHeight] = useState(260);

  const selected = COUNTRY_OPTIONS.find((c) => c.code === value);
  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return COUNTRY_OPTIONS;
    return COUNTRY_OPTIONS.filter(
      (c) => c.label.toLowerCase().includes(q) || c.code.toLowerCase() === q || (DIAL_CODES[c.code] ?? "").includes(q),
    );
  }, [query]);

  // Close on outside click.
  useEffect(() => {
    if (!open) return;
    function onDown(e: MouseEvent) {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  // Focus the search box without letting the browser scroll any container.
  useEffect(() => {
    if (open) searchRef.current?.focus({ preventScroll: true });
  }, [open]);

  // Keep the highlighted option in view while arrowing through the list.
  useEffect(() => {
    if (!open) return;
    // Scroll only the list (scrollIntoView would also nudge the page itself).
    const list = listRef.current;
    const item = list?.querySelector<HTMLElement>(`[data-idx="${active}"]`);
    if (!list || !item) return;
    if (item.offsetTop < list.scrollTop) list.scrollTop = item.offsetTop;
    else if (item.offsetTop + item.offsetHeight > list.scrollTop + list.clientHeight) {
      list.scrollTop = item.offsetTop + item.offsetHeight - list.clientHeight;
    }
  }, [active, open]);

  function openList() {
    // Fit the panel into the space below the field (it never flips upward).
    const rect = wrapRef.current?.getBoundingClientRect();
    if (rect) setMaxHeight(Math.max(140, Math.min(300, (window.innerHeight - rect.bottom) / uiZoom() - 64)));
    const idx = COUNTRY_OPTIONS.findIndex((c) => c.code === value);
    setQuery("");
    setActive(Math.max(0, idx));
    setOpen(true);
  }

  function pick(code: string) {
    onChange(code);
    setOpen(false);
  }

  function onKeyDown(e: KeyboardEvent) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((i) => Math.min(matches.length - 1, i + 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((i) => Math.max(0, i - 1));
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (matches[active]) pick(matches[active].code);
    } else if (e.key === "Escape") {
      setOpen(false);
    }
  }

  return (
    <div className="country-select" ref={wrapRef}>
      <button
        type="button"
        id={id}
        className={`country-select-trigger${open ? " open" : ""}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => (open ? setOpen(false) : openList())}
      >
        <span className={selected ? "" : "placeholder"}>{selected ? selected.label : placeholder}</span>
        <Icon name="chevronDown" size={14} />
      </button>
      {/* Carries the value + native "required" validation for the form. */}
      <input
        className="country-select-value"
        name={name}
        value={value}
        required={required}
        tabIndex={-1}
        aria-hidden="true"
        onChange={() => {}}
        onFocus={openList}
      />

      {open && (
        <div className="country-select-panel">
          <div className="country-select-search">
            <Icon name="search" size={14} />
            <input
              ref={searchRef}
              type="text"
              placeholder="Search country or code"
              value={query}
              autoComplete="off"
              onChange={(e) => {
                setQuery(e.target.value);
                setActive(0);
              }}
              onKeyDown={onKeyDown}
            />
          </div>
          <ul className="country-select-list" role="listbox" ref={listRef} style={{ maxHeight }}>
            {matches.length === 0 && <li className="country-select-empty">No country found</li>}
            {matches.map((c, i) => (
              <li
                key={c.code}
                data-idx={i}
                role="option"
                aria-selected={c.code === value}
                className={`${i === active ? "active" : ""}${c.code === value ? " selected" : ""}`}
                onMouseEnter={() => setActive(i)}
                onMouseDown={(e) => {
                  e.preventDefault();
                  pick(c.code);
                }}
              >
                <span>{c.label}</span>
                <span className="dial">{DIAL_CODES[c.code]}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
