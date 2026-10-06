"use client";

import { useId, type ChangeEvent } from "react";

// The extra box that appears when someone picks "Other" or "Custom" in a
// dropdown / option list — so they can say what they actually mean. Render it
// only while that option is selected (or pass `show`); it posts under `name`.

export function OtherDetailField({
  show = true,
  name,
  label,
  placeholder,
  value,
  defaultValue,
  onChange,
  required = true,
  maxLength = 120,
  rows,
  hint,
}: {
  show?: boolean;
  name: string;
  label: string;
  placeholder?: string;
  /** Controlled value (pass with onChange) … */
  value?: string;
  /** … or just a starting value. */
  defaultValue?: string;
  onChange?: (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => void;
  required?: boolean;
  maxLength?: number;
  /** Set for a multi-line box (e.g. describing a custom campaign type). */
  rows?: number;
  hint?: string;
}) {
  const id = useId();
  if (!show) return null;
  const shared = { id, name, placeholder, required, maxLength, "aria-label": label } as const;
  return (
    <div className="field other-detail">
      <label htmlFor={id}>
        {label} {required && <span className="req">*</span>}
      </label>
      {rows ? (
        <textarea {...shared} rows={rows} value={value} defaultValue={value === undefined ? defaultValue : undefined} onChange={onChange} autoFocus />
      ) : (
        <input {...shared} type="text" value={value} defaultValue={value === undefined ? defaultValue : undefined} onChange={onChange} autoFocus />
      )}
      {hint && <div className="hint">{hint}</div>}
    </div>
  );
}
