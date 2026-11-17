"use client";

import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/icons/Icon";
import { uiZoom } from "@/lib/ui-zoom";

// The dropdown used by every admin filter bar. It replaces the browser's own
// <select> (which ignores the theme) but still works inside a plain GET form:
// the chosen value sits in a hidden input, and picking an option runs the
// filter straight away.

export function FilterSelect({
  name,
  label,
  options,
  value,
  submitOnChange = true,
}: {
  name: string;
  /** Shown before the value: "Status: All". */
  label: string;
  options: { value: string; label: string }[];
  value?: string;
  submitOnChange?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [current, setCurrent] = useState(value ?? "");
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  const [pos, setPos] = useState<{ top: number; left: number }>({ top: 0, left: 0 });

  // A new URL (clear, tab change …) hands in a new value.
  useEffect(() => setCurrent(value ?? ""), [value]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    const close = () => setOpen(false);
    const onScroll = (e: Event) => {
      // Scrolling the menu itself must not close it.
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    window.addEventListener("resize", close);
    window.addEventListener("scroll", onScroll, true);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", close);
      window.removeEventListener("scroll", onScroll, true);
    };
  }, [open]);

  const selected = options.find((o) => o.value === current);

  function pick(next: string) {
    setCurrent(next);
    setOpen(false);
    // The hidden input has to hold the new value before the form is sent.
    if (inputRef.current) inputRef.current.value = next;
    if (submitOnChange) inputRef.current?.form?.requestSubmit();
  }

  return (
    <div className="drf fsel" ref={rootRef}>
      <input ref={inputRef} type="hidden" name={name} defaultValue={current} />
      <button
        ref={btnRef}
        type="button"
        className={`drf-btn${selected ? " is-active" : ""}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={label}
        onClick={() => {
          const r = btnRef.current?.getBoundingClientRect();
          const z = uiZoom();
          if (r) setPos({ top: r.bottom / z + 6, left: r.left / z });
          setOpen((v) => !v);
        }}
      >
        <span>
          {label}: <b>{selected ? selected.label : "All"}</b>
        </span>
        <Icon name="chevronDown" size={12} />
      </button>
      {open && (
        <div className="drf-menu fsel-menu" role="listbox" aria-label={label} style={{ top: pos.top, left: pos.left }}>
          <button type="button" role="option" aria-selected={!selected} className={!selected ? "is-current" : ""} onClick={() => pick("")}>
            All
          </button>
          {options.map((o) => (
            <button type="button" role="option" aria-selected={o.value === current} key={o.value} className={o.value === current ? "is-current" : ""} onClick={() => pick(o.value)}>
              {o.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
