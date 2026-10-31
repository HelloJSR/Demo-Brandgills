"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "@/components/icons/Icon";

const WEEKDAYS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];
const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];
const YEARS_PER_PAGE = 12;

function toISODate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function fromISODate(s: string | undefined): Date | null {
  if (!s) return null;
  const [y, m, d] = s.split("-").map(Number);
  if (!y || !m || !d) return null;
  return new Date(y, m - 1, d);
}

function fmtDisplay(s: string): string {
  const d = fromISODate(s);
  if (!d) return "";
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

type View = "days" | "months" | "years";

export function DatePicker({
  name,
  id,
  required,
  defaultValue,
  value: controlledValue,
  placeholder = "Select a date",
  onChange,
  min,
  max,
  invalid,
  openToYear,
}: {
  name: string;
  id?: string;
  required?: boolean;
  defaultValue?: string;
  /** Makes the picker controlled (YYYY-MM-DD, or "" for empty). */
  value?: string;
  placeholder?: string;
  onChange?: (value: string) => void;
  /** Earliest / latest selectable date, YYYY-MM-DD. */
  min?: string;
  max?: string;
  invalid?: boolean;
  /** When empty, open on the year grid (e.g. date of birth). */
  openToYear?: boolean;
}) {
  const [internal, setInternal] = useState(defaultValue ?? "");
  const value = controlledValue ?? internal;
  function setValue(v: string) {
    if (controlledValue === undefined) setInternal(v);
    onChange?.(v);
  }

  const [open, setOpen] = useState(false);
  const [view, setView] = useState<View>("days");
  const today = useMemo(() => new Date(), []);
  const minDate = fromISODate(min);
  const maxDate = fromISODate(max);
  const anchor = fromISODate(value) ?? (maxDate && maxDate < today ? maxDate : today);
  const [viewYear, setViewYear] = useState(anchor.getFullYear());
  const [viewMonth, setViewMonth] = useState(anchor.getMonth());
  const [yearPage, setYearPage] = useState(anchor.getFullYear() - (YEARS_PER_PAGE - 1));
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

  const dayOut = (d: Date) => (!!minDate && d < minDate) || (!!maxDate && d > maxDate);
  const monthOut = (y: number, m: number) =>
    (!!minDate && new Date(y, m + 1, 0) < minDate) || (!!maxDate && new Date(y, m, 1) > maxDate);
  const yearOut = (y: number) => (!!minDate && y < minDate.getFullYear()) || (!!maxDate && y > maxDate.getFullYear());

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
    const d = new Date(viewYear, viewMonth + delta, 1);
    setViewMonth(d.getMonth());
    setViewYear(d.getFullYear());
  }

  function selectDay(d: Date) {
    if (dayOut(d)) return;
    setValue(toISODate(d));
    setOpen(false);
  }

  function toggle() {
    if (!open) {
      const a = fromISODate(value) ?? anchor;
      setViewYear(a.getFullYear());
      setViewMonth(a.getMonth());
      setYearPage(a.getFullYear() - (YEARS_PER_PAGE - 1));
      setView(!value && openToYear ? "years" : "days");
    }
    setOpen((o) => !o);
  }

  const prevDisabled =
    view === "days" ? monthOut(viewYear, viewMonth - 1) && !!minDate : view === "months" ? yearOut(viewYear - 1) : yearOut(yearPage - 1);
  const nextDisabled =
    view === "days"
      ? !!maxDate && new Date(viewYear, viewMonth + 1, 1) > maxDate
      : view === "months"
        ? yearOut(viewYear + 1)
        : yearOut(yearPage + YEARS_PER_PAGE);
  const step = (dir: 1 | -1) => {
    if (view === "days") goMonth(dir);
    else if (view === "months") setViewYear((y) => y + dir);
    else setYearPage((p) => p + dir * YEARS_PER_PAGE);
  };

  const todayOut = dayOut(new Date(today.getFullYear(), today.getMonth(), today.getDate()));

  return (
    <div className="date-picker" ref={rootRef}>
      {/* A real (invisible) input, so a required date is checked like any field — a type="hidden" one never is. */}
      <input className="date-picker-value" name={name} value={value} required={required} tabIndex={-1} aria-hidden="true" onChange={() => {}} />
      <button
        type="button"
        id={id}
        className={`date-picker-trigger${open ? " open" : ""}${invalid ? " is-err" : ""}`}
        aria-expanded={open}
        onClick={toggle}
      >
        <Icon name="calendar" size={15} />
        <span className={value ? "" : "date-picker-placeholder"}>{value ? fmtDisplay(value) : placeholder}</span>
        <Icon name="chevronDown" size={13} />
      </button>

      {open && (
        <div className="date-picker-popover" role="dialog" aria-label="Choose a date">
          <div className="date-picker-header">
            {view === "days" && (
              <button type="button" className="date-picker-title" onClick={() => setView("months")}>
                {MONTHS[viewMonth]} {viewYear}
                <Icon name="chevronDown" size={12} />
              </button>
            )}
            {view === "months" && (
              <button
                type="button"
                className="date-picker-title"
                onClick={() => {
                  setYearPage(viewYear - (YEARS_PER_PAGE - 1));
                  setView("years");
                }}
              >
                {viewYear}
                <Icon name="chevronDown" size={12} />
              </button>
            )}
            {view === "years" && (
              <span className="date-picker-title static">
                {yearPage} – {yearPage + YEARS_PER_PAGE - 1}
              </span>
            )}
            <div className="date-picker-nav">
              <button type="button" onClick={() => step(-1)} disabled={prevDisabled} aria-label="Previous">
                <Icon name="chevronLeft" size={14} />
              </button>
              <button type="button" onClick={() => step(1)} disabled={nextDisabled} aria-label="Next">
                <Icon name="chevronRight" size={14} />
              </button>
            </div>
          </div>

          {view === "days" && (
            <>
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
                  const out = dayOut(date);
                  return (
                    <button
                      type="button"
                      key={i}
                      disabled={out}
                      className={`date-picker-day${inMonth ? "" : " muted"}${isSelected ? " selected" : ""}${isToday && !isSelected ? " today" : ""}`}
                      onClick={() => selectDay(date)}
                    >
                      {date.getDate()}
                    </button>
                  );
                })}
              </div>
            </>
          )}

          {view === "months" && (
            <div className="date-picker-cells">
              {MONTHS.map((m, i) => {
                const on = !!value && fromISODate(value)?.getFullYear() === viewYear && fromISODate(value)?.getMonth() === i;
                return (
                  <button
                    type="button"
                    key={m}
                    disabled={monthOut(viewYear, i)}
                    className={`date-picker-cell${on ? " selected" : ""}${viewYear === today.getFullYear() && i === today.getMonth() && !on ? " today" : ""}`}
                    onClick={() => {
                      setViewMonth(i);
                      setView("days");
                    }}
                  >
                    {m.slice(0, 3)}
                  </button>
                );
              })}
            </div>
          )}

          {view === "years" && (
            <div className="date-picker-cells">
              {Array.from({ length: YEARS_PER_PAGE }, (_, i) => yearPage + i).map((y) => {
                const on = !!value && fromISODate(value)?.getFullYear() === y;
                return (
                  <button
                    type="button"
                    key={y}
                    disabled={yearOut(y)}
                    className={`date-picker-cell${on ? " selected" : ""}${y === today.getFullYear() && !on ? " today" : ""}`}
                    onClick={() => {
                      setViewYear(y);
                      setView("months");
                    }}
                  >
                    {y}
                  </button>
                );
              })}
            </div>
          )}

          <div className="date-picker-footer">
            <button type="button" onClick={() => setValue("")} disabled={!value}>
              Clear
            </button>
            {value && <span className="date-picker-chosen">{fmtDisplay(value)}</span>}
            <button type="button" onClick={() => selectDay(today)} disabled={todayOut}>
              Today
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
