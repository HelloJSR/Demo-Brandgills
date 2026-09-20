"use client";

import { useEffect, useRef, useState, type ChangeEvent } from "react";

interface LocationSuggestion {
  id: string;
  label: string;
}

/** A plain text field backed by a world-address search (via /api/geocode) —
    type any city, state or country and pick a real match, or just keep
    typing free text since nothing here restricts the field to the list. */
export function LocationAutocomplete({
  id,
  name,
  value,
  onChange,
  placeholder,
  required,
}: {
  id?: string;
  name: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  required?: boolean;
}) {
  const [suggestions, setSuggestions] = useState<LocationSuggestion[]>([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const abortRef = useRef<AbortController | null>(null);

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

  useEffect(() => {
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, []);

  function handleChange(e: ChangeEvent<HTMLInputElement>) {
    const next = e.target.value;
    onChange(next);
    setOpen(true);

    const q = next.trim();
    if (debounceRef.current) clearTimeout(debounceRef.current);
    if (q.length < 3) {
      setSuggestions([]);
      setLoading(false);
      return;
    }
    debounceRef.current = setTimeout(async () => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      setLoading(true);
      try {
        const res = await fetch(`/api/geocode?q=${encodeURIComponent(q)}`, { signal: controller.signal });
        const data = (await res.json()) as LocationSuggestion[];
        setSuggestions(Array.isArray(data) ? data : []);
      } catch {
        // Aborted by a newer keystroke, or a network hiccup — leave the
        // field as free text, nothing else to recover here.
      } finally {
        setLoading(false);
      }
    }, 400);
  }

  function pick(label: string) {
    onChange(label);
    setSuggestions([]);
    setOpen(false);
  }

  return (
    <div className="location-autocomplete" ref={rootRef}>
      <input
        id={id}
        name={name}
        type="text"
        autoComplete="off"
        value={value}
        placeholder={placeholder}
        required={required}
        onFocus={() => setOpen(true)}
        onChange={handleChange}
      />
      {open && (loading || suggestions.length > 0) && (
        <div className="custom-select-popover">
          {loading && <div className="multiselect-empty">Searching…</div>}
          {!loading &&
            suggestions.map((s) => (
              <button type="button" key={s.id} className="custom-select-option" onClick={() => pick(s.label)}>
                {s.label}
              </button>
            ))}
        </div>
      )}
    </div>
  );
}
