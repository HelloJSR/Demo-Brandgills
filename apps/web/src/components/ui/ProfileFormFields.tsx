"use client";

import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/icons/Icon";

// Field components for the profile editors: chips, choice buttons, a switch,
// and the audience split. They send the same values the old plain inputs
// sent (comma-separated text, numbers, radio / checkbox values), so the save
// actions don't change.

// ---- Chips: type, press Enter / comma, tap a suggestion, or pick from the dropdown ----
export function ChipsField({
  id,
  name,
  label,
  initial,
  suggestions = [],
  max,
  placeholder,
  hint,
  suggestionsLabel = "Popular:",
}: {
  id: string;
  name: string;
  label: string;
  initial: string[];
  suggestions?: readonly string[];
  /** Soft cap on how many can be added (existing ones are never dropped). */
  max?: number;
  placeholder?: string;
  hint?: string;
  suggestionsLabel?: string;
}) {
  const [items, setItems] = useState<string[]>(initial);
  const [draft, setDraft] = useState("");
  const [note, setNote] = useState<string | null>(null);
  // The dropdown of every suggestion (themed like the site's other menus).
  const [open, setOpen] = useState(false);
  const [hi, setHi] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const atMax = max !== undefined && items.length >= max;
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
        if (draft.trim()) add(draft);
      }
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- add() reads the latest items through state
  }, [open, draft]);

  function add(raw: string) {
    const parts = raw
      .split(",")
      .map((p) => p.trim())
      .filter(Boolean);
    if (!parts.length) {
      setDraft("");
      return;
    }
    let next = items;
    for (const p of parts) {
      if (next.some((x) => x.toLowerCase() === p.toLowerCase())) continue;
      if (max !== undefined && next.length >= max) {
        setNote(`You can add up to ${max}. Remove one to add another.`);
        break;
      }
      next = [...next, p];
      setNote(null);
    }
    setItems(next);
    setDraft("");
  }
  const remove = (v: string) => {
    setItems((xs) => xs.filter((x) => x !== v));
    setNote(null);
  };

  const q = draft.trim().toLowerCase();
  const has = (s: string) => items.some((x) => x.toLowerCase() === s.toLowerCase());
  const shown = suggestions.filter((s) => !has(s) && (!q || s.toLowerCase().includes(q))).slice(0, 6);
  const menu = suggestions.filter((s) => !q || s.toLowerCase().includes(q));
  const toggle = (s: string) => {
    if (has(s)) remove(items.find((x) => x.toLowerCase() === s.toLowerCase()) ?? s);
    else add(s);
  };

  return (
    <div className="field cf">
      <label className="fl" htmlFor={id}>
        {label}
        {max !== undefined && (
          <em className="fc">
            {items.length} of {max}
          </em>
        )}
      </label>
      <div className="cf-wrap" ref={rootRef}>
      <div className="cf-box" onClick={(e) => e.currentTarget.querySelector("input")?.focus()}>
        {items.map((v) => (
          <span className="cf-chip" key={v}>
            {v}
            <button type="button" onClick={() => remove(v)} aria-label={`Remove ${v}`}>
              ✕
            </button>
          </span>
        ))}
        <input
          id={id}
          type="text"
          value={draft}
          placeholder={items.length ? (atMax ? "" : "Add another…") : placeholder}
          role={suggestions.length ? "combobox" : undefined}
          aria-expanded={suggestions.length ? open : undefined}
          aria-controls={suggestions.length ? `${id}-menu` : undefined}
          autoComplete="off"
          onChange={(e) => {
            const v = e.target.value;
            if (v.includes(",")) add(v);
            else {
              setDraft(v);
              setHi(0);
              if (suggestions.length) setOpen(true);
            }
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown" && suggestions.length) {
              e.preventDefault();
              if (!open) setOpen(true);
              else setHi((h) => Math.min(h + 1, Math.max(0, menu.length - 1)));
            } else if (e.key === "ArrowUp" && open) {
              e.preventDefault();
              setHi((h) => Math.max(0, h - 1));
            } else if (e.key === "Escape" && open) {
              setOpen(false);
            } else if (e.key === "Enter") {
              e.preventDefault(); // Enter adds the chip — it must not submit the form
              const pick = open ? menu[hi] : undefined;
              if (!draft.trim()) {
                if (pick) toggle(pick);
              } else add(pick && !has(pick) ? pick : draft);
            } else if (e.key === "Backspace" && !draft && items.length) {
              setItems((xs) => xs.slice(0, -1));
            }
          }}
          onBlur={() => {
            // Typed text becomes a chip unless the click went into the dropdown.
            if (!open) add(draft);
          }}
        />
        {suggestions.length > 0 && (
          <button
            type="button"
            className={`cf-toggle${open ? " open" : ""}`}
            aria-label={open ? `Close the ${label.toLowerCase()} list` : `Open the ${label.toLowerCase()} list`}
            onClick={(e) => {
              e.stopPropagation();
              setOpen((o) => !o);
              setHi(0);
            }}
          >
            <Icon name="chevronDown" size={15} />
          </button>
        )}
      </div>
      {open && suggestions.length > 0 && (
        <div className="custom-select-popover cf-menu" id={`${id}-menu`} role="listbox" aria-multiselectable="true" aria-label={label}>
          {menu.length === 0 ? (
            <div className="cf-menu-empty">{draft.trim() ? <>Press Enter to add &ldquo;{draft.trim()}&rdquo;</> : "Nothing to show"}</div>
          ) : (
            menu.map((s, i) => {
              const on = has(s);
              return (
                <button
                  type="button"
                  role="option"
                  aria-selected={on}
                  key={s}
                  className={`custom-select-option cf-opt${on ? " selected" : ""}${i === hi ? " is-hi" : ""}`}
                  disabled={!on && atMax}
                  onMouseDown={(e) => e.preventDefault()}
                  onMouseEnter={() => setHi(i)}
                  onClick={() => toggle(s)}
                >
                  <span>{s}</span>
                  {on && <Icon name="check" size={13} />}
                </button>
              );
            })
          )}
          {max !== undefined && (
            <div className="cf-menu-foot">
              {items.length} of {max} chosen{atMax ? " · remove one to add another" : ""}
            </div>
          )}
        </div>
      )}
      </div>
      <input type="hidden" name={name} value={items.join(", ")} />
      {shown.length > 0 && !atMax && (
        <div className="cf-sug">
          <small>{suggestionsLabel}</small>
          {shown.map((s) => (
            <button type="button" key={s} onClick={() => add(s)}>
              + {s}
            </button>
          ))}
        </div>
      )}
      {note && <div className="hint cf-note">{note}</div>}
      {hint && <div className="hint">{hint}</div>}
    </div>
  );
}

// ---- Choice buttons instead of a dropdown ----
export function SegmentedField({
  name,
  label,
  options,
  defaultValue,
  hint,
}: {
  name: string;
  label: string;
  options: { value: string; label: string }[];
  defaultValue: string;
  hint?: string;
}) {
  const [value, setValue] = useState(defaultValue);
  return (
    <div className="field">
      <label>{label}</label>
      <div className="seg" role="radiogroup" aria-label={label}>
        {options.map((o) => (
          <label key={o.value} className={`seg-opt${value === o.value ? " is-on" : ""}${o.value === "Available" ? " is-ok" : ""}`}>
            <input type="radio" name={name} value={o.value} checked={value === o.value} onChange={() => setValue(o.value)} className="visually-hidden" />
            {o.label}
          </label>
        ))}
      </div>
      {hint && <div className="hint">{hint}</div>}
    </div>
  );
}

// ---- A checkbox shown as a switch (still a checkbox: sends "on" when checked) ----
export function SwitchField({ name, title, hint, defaultChecked }: { name: string; title: string; hint: string; defaultChecked: boolean }) {
  return (
    <label className="sw-row">
      <input type="checkbox" name={name} defaultChecked={defaultChecked} className="sw-input visually-hidden" />
      <span className="sw-track" aria-hidden />
      <span className="sw-text">
        <b>{title}</b>
        <small>{hint}</small>
      </span>
    </label>
  );
}

// ---- Audience: gender bar + age split with a 100% check ----
const AGE_LABELS = ["18-24", "25-34", "35-44", "45+"] as const;
const AGE_SHADES = ["#f4c15d", "#d9a856", "#b8863a", "#7a5316"];

export function AudienceFields({ femalePct, ageBands }: { femalePct: number | null; ageBands: { k: string; v: number }[] | null }) {
  const [female, setFemale] = useState(femalePct != null ? String(femalePct) : "");
  const [ages, setAges] = useState<Record<string, string>>(() => Object.fromEntries(AGE_LABELS.map((k) => [k, String(ageBands?.find((b) => b.k === k)?.v ?? "")])));

  const f = Math.min(100, Math.max(0, Number(female) || 0));
  const nums = AGE_LABELS.map((k) => Math.max(0, Number(ages[k]) || 0));
  const total = nums.reduce((a, b) => a + b, 0);
  const top = total > 0 ? nums.indexOf(Math.max(...nums)) : -1;

  return (
    <>
      <div className="field">
        <label className="fl" htmlFor="gender_female_pct">
          Female Audience %{female !== "" && <em className="fc">Male {100 - f}% (auto)</em>}
        </label>
        <input
          id="gender_female_pct"
          name="gender_female_pct"
          type="number"
          min="0"
          max="100"
          value={female}
          onChange={(e) => setFemale(e.target.value)}
          placeholder="78"
          style={{ maxWidth: 160 }}
        />
        {female !== "" && (
          <div className="gb" aria-hidden>
            <i style={{ width: `${f}%` }} />
            <i style={{ width: `${100 - f}%` }} />
          </div>
        )}
        <div className="hint">From your platform insights (Instagram / YouTube analytics).</div>
      </div>

      <div className="field as-wide">
        <label className="fl">
          Age Band Split (%) <em className="fc">total must be 100%</em>
        </label>
        <div className="ab">
          {AGE_LABELS.map((label, i) => (
            <div key={label} className={`ab-box${top === i ? " is-top" : ""}`}>
              <small>
                {label}
                {top === i && <span className="ab-tag">TOP</span>}
              </small>
              <input
                name={`age_band_${label}`}
                type="number"
                min="0"
                max="100"
                value={ages[label]}
                onChange={(e) => setAges((a) => ({ ...a, [label]: e.target.value }))}
                aria-label={`Age ${label}`}
              />
            </div>
          ))}
        </div>
        {total > 0 && (
          <>
            <div className="as" aria-hidden>
              {nums.map((n, i) => (
                <i key={AGE_LABELS[i]} style={{ width: `${(n / Math.max(total, 100)) * 100}%`, background: AGE_SHADES[i] }} />
              ))}
            </div>
            <div className={`as-note ${total === 100 ? "is-ok" : "is-warn"}`}>
              {total === 100
                ? `✓ Adds up to 100% — most of your audience is ${AGE_LABELS[top]}`
                : total > 100
                  ? `Adds up to ${total}% — it should be 100%. Lower some values by ${total - 100}.`
                  : `Adds up to ${total}% — ${100 - total}% still to assign (it should be 100%).`}
            </div>
          </>
        )}
      </div>
    </>
  );
}
