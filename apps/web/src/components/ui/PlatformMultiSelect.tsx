"use client";

import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/icons/Icon";
import { PlatformBadge } from "@/components/creator/PlatformBadge";

// A select-looking dropdown that allows several platforms: the trigger shows
// the chosen ones as tags, the menu lists every platform with a checkbox.
// With `name`, each pick is posted as its own hidden input.

export function PlatformMultiSelect({
  id,
  name,
  options,
  value,
  onChange,
  placeholder = "Select platforms",
}: {
  id?: string;
  name?: string;
  options: string[];
  value: string[];
  onChange: (next: string[]) => void;
  placeholder?: string;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    // Capture phase: Esc closes just this menu, not a modal around it.
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey, true);
    };
  }, [open]);

  const toggle = (p: string) => onChange(value.includes(p) ? value.filter((x) => x !== p) : [...value, p]);
  const all = [...options, ...value.filter((v) => !options.includes(v))];

  return (
    <div className={`pms${open ? " is-open" : ""}`} ref={rootRef}>
      {name && value.map((p) => <input key={p} type="hidden" name={name} value={p} />)}
      <button id={id} type="button" className="pms-trigger" aria-haspopup="listbox" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        {value.length === 0 ? (
          <span className="pms-placeholder">{placeholder}</span>
        ) : (
          <span className="pms-values">
            {value.map((p) => (
              <span key={p} className="pms-tag">
                <PlatformBadge name={p} iconOnly />
                {p}
                <span
                  role="button"
                  tabIndex={-1}
                  className="pms-tag-x"
                  aria-label={`Remove ${p}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    toggle(p);
                  }}
                >
                  <Icon name="close" size={10} />
                </span>
              </span>
            ))}
          </span>
        )}
        <Icon name="chevronDown" size={16} />
      </button>

      {open && (
        <div className="pms-menu" role="listbox" aria-multiselectable="true" aria-label="Platforms">
          {all.map((p) => {
            const on = value.includes(p);
            return (
              <button type="button" role="option" aria-selected={on} key={p} className={on ? "is-on" : undefined} onClick={() => toggle(p)}>
                <span className="pms-check">{on && <Icon name="check" size={11} />}</span>
                <PlatformBadge name={p} iconOnly />
                <span>{p}</span>
              </button>
            );
          })}
          <div className="pms-foot">
            <span>{value.length ? `${value.length} selected` : "Choose one or more"}</span>
            {value.length > 0 && (
              <button type="button" onClick={() => onChange([])}>
                Clear
              </button>
            )}
            <button type="button" className="pms-done" onClick={() => setOpen(false)}>
              Done
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
