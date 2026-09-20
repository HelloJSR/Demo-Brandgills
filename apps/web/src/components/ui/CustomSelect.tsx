"use client";

import { useEffect, useRef, useState } from "react";
import { Icon, type IconName } from "@/components/icons/Icon";

export interface SelectOption {
  label: string;
  value: string;
}

export function CustomSelect({
  value,
  onChange,
  options,
  ariaLabel,
  icon,
}: {
  value: string;
  onChange: (value: string) => void;
  options: SelectOption[];
  ariaLabel?: string;
  /** Optional leading icon in the trigger, before the selected label. */
  icon?: IconName;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const selected = options.find((o) => o.value === value) ?? options[0];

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

  return (
    <div className="custom-select" ref={rootRef}>
      <button type="button" className="custom-select-trigger" onClick={() => setOpen((o) => !o)} aria-label={ariaLabel}>
        {icon && <Icon name={icon} size={13} />}
        <span>{selected?.label ?? ""}</span>
        <Icon name="chevronDown" size={13} />
      </button>
      {open && (
        <div className="custom-select-popover">
          {options.map((o) => (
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
          ))}
        </div>
      )}
    </div>
  );
}
