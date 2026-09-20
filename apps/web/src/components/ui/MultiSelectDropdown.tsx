"use client";

import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/icons/Icon";

export function MultiSelectDropdown({
  id,
  options,
  selected,
  onChange,
  placeholder,
  ariaLabel,
}: {
  id?: string;
  options: readonly string[];
  selected: string[];
  onChange: (next: string[]) => void;
  placeholder?: string;
  ariaLabel?: string;
}) {
  const [query, setQuery] = useState("");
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

  const filtered = options.filter((o) => !selected.includes(o) && o.toLowerCase().includes(query.toLowerCase()));

  function add(option: string) {
    onChange([...selected, option]);
    setQuery("");
  }
  function remove(option: string) {
    onChange(selected.filter((s) => s !== option));
  }

  return (
    <div className="multiselect" ref={rootRef}>
      <div className="multiselect-control" onClick={() => setOpen(true)}>
        {selected.map((s) => (
          <span className="multiselect-chip" key={s}>
            {s}
            <button
              type="button"
              aria-label={`Remove ${s}`}
              onClick={(e) => {
                e.stopPropagation();
                remove(s);
              }}
            >
              <Icon name="close" size={10} />
            </button>
          </span>
        ))}
        <input
          id={id}
          type="text"
          value={query}
          placeholder={selected.length === 0 ? placeholder : ""}
          aria-label={ariaLabel}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
        />
      </div>
      {open && filtered.length > 0 && (
        <div className="custom-select-popover">
          {filtered.map((option) => (
            <button type="button" key={option} className="custom-select-option" onClick={() => add(option)}>
              {option}
            </button>
          ))}
        </div>
      )}
      {open && filtered.length === 0 && query && <div className="custom-select-popover multiselect-empty">No matches.</div>}
    </div>
  );
}
