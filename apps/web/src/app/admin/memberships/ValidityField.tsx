"use client";

import { useState } from "react";

// How long a membership lasts: Monthly, Quarterly, Yearly, or a custom number of days.
const PRESETS = [
  { key: "monthly", label: "Monthly", days: 30 },
  { key: "quarterly", label: "Quarterly", days: 90 },
  { key: "yearly", label: "Yearly", days: 365 },
] as const;

export function ValidityField({ days }: { days: number }) {
  const preset = PRESETS.find((p) => p.days === days);
  const [choice, setChoice] = useState<string>(preset ? preset.key : "custom");
  const [custom, setCustom] = useState<number>(days);
  const value = PRESETS.find((p) => p.key === choice)?.days ?? custom;

  return (
    <div className="field">
      <label htmlFor="duration_choice">Validity</label>
      <div className="adm-validity" role="radiogroup" id="duration_choice" aria-label="Validity">
        {[...PRESETS, { key: "custom", label: "Custom days", days: 0 }].map((p) => (
          <button key={p.key} type="button" role="radio" aria-checked={choice === p.key} className={choice === p.key ? "on" : ""} onClick={() => setChoice(p.key)}>
            {p.label}
            {p.days > 0 && <small>{p.days} days</small>}
          </button>
        ))}
      </div>
      {choice === "custom" && (
        <div className="adm-validity-custom">
          <input type="number" min={1} max={1825} step={1} value={Number.isFinite(custom) ? custom : ""} onChange={(e) => setCustom(Math.round(Number(e.target.value)))} aria-label="Number of days" required />
          <span>days</span>
        </div>
      )}
      <input type="hidden" name="duration_days" value={value > 0 ? value : ""} />
      <span className="hint">Members see Monthly, Quarterly and Yearly plans under their own tabs on the plans page.</span>
    </div>
  );
}
