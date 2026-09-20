"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "@/components/icons/Icon";

const WEEKDAYS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];
const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

function toISODate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function fromISODate(s: string): Date | null {
  if (!s) return null;
  const [y, m, d] = s.split("-").map(Number);
  if (!y || !m || !d) return null;
  return new Date(y, m - 1, d);
}

function fmtDisplay(s: string): string {
  const d = fromISODate(s);
  if (!d) return "";
  return d.toLocaleDateString("en-US", { day: "numeric", month: "short", year: "numeric" });
}

export function DatePicker({
  name,
  id,
  required,
  defaultValue,
  placeholder = "Select a date",
  onChange,
}: {
  name: string;
  id?: string;
  required?: boolean;
  defaultValue?: string;
  placeholder?: string;
  onChange?: (value: string) => void;
}) {
  const [value, setValueState] = useState(defaultValue ?? "");
  function setValue(v: string) {
    setValueState(v);
    onChange?.(v);
  }
  const [open, setOpen] = useState(false);
  const today = useMemo(() => new Date(), []);
  const anchor = fromISODate(value) ?? today;
  const [viewYear, setViewYear] = useState(anchor.getFullYear());
  const [viewMonth, setViewMonth] = useState(anchor.getMonth());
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

  const cells = useMemo(() => {
    const first = new Date(viewYear, viewMonth, 1);
    const startOffset = first.getDay();
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const daysInPrevMonth = new Date(viewYear, viewMonth, 0).getDate();
    const out: { date: Date; inMonth: boolean }[] = [];
    for (let i = startOffset - 1; i >= 0; i--) {
      out.push({ date: new Date(viewYear, viewMonth - 1, daysInPrevMonth - i), inMonth: false });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      out.push({ date: new Date(viewYear, viewMonth, d), inMonth: true });
    }
    while (out.length % 7 !== 0 || out.length < 42) {
      const last = out[out.length - 1].date;
      out.push({ date: new Date(last.getFullYear(), last.getMonth(), last.getDate() + 1), inMonth: false });
    }
    return out;
  }, [viewYear, viewMonth]);

  function goMonth(delta: number) {
    let m = viewMonth + delta;
    let y = viewYear;
    if (m < 0) {
      m = 11;
      y -= 1;
    } else if (m > 11) {
      m = 0;
      y += 1;
    }
    setViewMonth(m);
    setViewYear(y);
  }

  function selectDay(d: Date) {
    setValue(toISODate(d));
    setOpen(false);
  }

  return (
    <div className="date-picker" ref={rootRef}>
      <input type="hidden" name={name} value={value} required={required} />
      <button
        type="button"
        id={id}
        className="date-picker-trigger"
        onClick={() => {
          const a = fromISODate(value) ?? today;
          setViewYear(a.getFullYear());
          setViewMonth(a.getMonth());
          setOpen((o) => !o);
        }}
      >
        <span className={value ? "" : "date-picker-placeholder"}>{value ? fmtDisplay(value) : placeholder}</span>
        <Icon name="calendar" size={15} />
      </button>

      {open && (
        <div className="date-picker-popover">
          <div className="date-picker-header">
            <span>
              {MONTHS[viewMonth]} {viewYear}
            </span>
            <div className="date-picker-nav">
              <button type="button" onClick={() => goMonth(-1)} aria-label="Previous month">
                <Icon name="chevronLeft" size={14} />
              </button>
              <button type="button" onClick={() => goMonth(1)} aria-label="Next month">
                <Icon name="chevronRight" size={14} />
              </button>
            </div>
          </div>
          <div className="date-picker-weekdays">
            {WEEKDAYS.map((w) => (
              <span key={w}>{w}</span>
            ))}
          </div>
          <div className="date-picker-grid">
            {cells.map(({ date, inMonth }, i) => {
              const iso = toISODate(date);
              const isSelected = iso === value;
              const isToday = iso === toISODate(today);
              return (
                <button
                  type="button"
                  key={i}
                  className={`date-picker-day${inMonth ? "" : " muted"}${isSelected ? " selected" : ""}${isToday && !isSelected ? " today" : ""}`}
                  onClick={() => selectDay(date)}
                >
                  {date.getDate()}
                </button>
              );
            })}
          </div>
          <div className="date-picker-footer">
            <button type="button" onClick={() => setValue("")}>
              Clear
            </button>
            <button type="button" onClick={() => selectDay(today)}>
              Today
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
