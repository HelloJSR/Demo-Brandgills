"use client";

import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { Icon } from "@/components/icons/Icon";
import { uiZoom } from "@/lib/ui-zoom";

export interface SearchSelectOption {
  value: string;
  label: string;
  /** Options with the same group are listed under one heading. */
  group?: string;
}

// A themed, searchable dropdown for long lists (it looks and works like the
// country picker): opens below the field, filters as you type, arrow keys and
// Enter to pick, and submits the value under `name` like a normal form field.
export function SearchSelect({
  id,
  name,
  value,
  onChange,
  options,
  required,
  placeholder = "Select",
  searchPlaceholder = "Search",
  emptyText = "Nothing found",
}: {
  id: string;
  name: string;
  value: string;
  onChange: (value: string) => void;
  options: SearchSelectOption[];
  required?: boolean;
  placeholder?: string;
  searchPlaceholder?: string;
  emptyText?: string;
}) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const [maxHeight, setMaxHeight] = useState(280);

  const selected = options.find((o) => o.value === value);
  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    // Names first; a group's whole list only when no name matches ("food" → Food & drink).
    const byLabel = options.filter((o) => o.label.toLowerCase().includes(q));
    return byLabel.length ? byLabel : options.filter((o) => (o.group ?? "").toLowerCase().includes(q));
  }, [query, options]);

  useEffect(() => {
    if (!open) return;
    function onDown(e: MouseEvent) {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  useEffect(() => {
    if (open) searchRef.current?.focus({ preventScroll: true });
  }, [open]);

  // Keep the highlighted option in view (scrolls the list only, never the page).
  useEffect(() => {
    if (!open) return;
    const list = listRef.current;
    const item = list?.querySelector<HTMLElement>(`[data-idx="${active}"]`);
    if (!list || !item) return;
    if (item.offsetTop < list.scrollTop) list.scrollTop = item.offsetTop;
    else if (item.offsetTop + item.offsetHeight > list.scrollTop + list.clientHeight) {
      list.scrollTop = item.offsetTop + item.offsetHeight - list.clientHeight;
    }
  }, [active, open]);

  function openList() {
    const rect = wrapRef.current?.getBoundingClientRect();
    if (rect) setMaxHeight(Math.max(160, Math.min(320, (window.innerHeight - rect.bottom) / uiZoom() - 64)));
    setQuery("");
    setActive(Math.max(0, options.findIndex((o) => o.value === value)));
    setOpen(true);
  }

  function pick(v: string) {
    onChange(v);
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
      if (matches[active]) pick(matches[active].value);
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
      <input className="country-select-value" name={name} value={value} required={required} tabIndex={-1} aria-hidden="true" onChange={() => {}} onFocus={openList} />

      {open && (
        <div className="country-select-panel">
          <div className="country-select-search">
            <Icon name="search" size={14} />
            <input
              ref={searchRef}
              type="text"
              placeholder={searchPlaceholder}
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
            {matches.length === 0 && <li className="country-select-empty">{emptyText}</li>}
            {matches.map((o, i) => (
              <SearchSelectRow
                key={o.value}
                option={o}
                index={i}
                heading={o.group && o.group !== matches[i - 1]?.group ? o.group : undefined}
                active={i === active}
                selected={o.value === value}
                onHover={() => setActive(i)}
                onPick={() => pick(o.value)}
              />
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function SearchSelectRow({
  option,
  index,
  heading,
  active,
  selected,
  onHover,
  onPick,
}: {
  option: SearchSelectOption;
  index: number;
  heading?: string;
  active: boolean;
  selected: boolean;
  onHover: () => void;
  onPick: () => void;
}) {
  return (
    <>
      {heading && (
        <li className="search-select-group" role="presentation">
          {heading}
        </li>
      )}
      <li
        data-idx={index}
        role="option"
        aria-selected={selected}
        className={`${active ? "active" : ""}${selected ? " selected" : ""}`}
        onMouseEnter={onHover}
        onMouseDown={(e) => {
          e.preventDefault();
          onPick();
        }}
      >
        <span>{option.label}</span>
        {selected && <Icon name="check" size={14} />}
      </li>
    </>
  );
}
