"use client";

import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/icons/Icon";
import { Modal } from "@/components/ui/Modal";
import { menuPosition, type MenuPosition } from "@/lib/menu-position";

// One date dropdown for every admin list: quick ranges (today, last 7 days,
// this month …) and a "Custom range" that opens a calendar in a modal. It
// writes plain `from` / `to` (YYYY-MM-DD) fields into the surrounding filter
// form, so the server pages keep reading the same two params as before; the
// extra `range` field only remembers which quick range was picked.

type Preset = "today" | "yesterday" | "last7" | "last30" | "last60" | "last90" | "week" | "last_month" | "month";
const PRESETS: { key: Preset; label: string }[] = [
  { key: "today", label: "Today" },
  { key: "yesterday", label: "Yesterday" },
  { key: "last7", label: "Last 7 days" },
  { key: "last30", label: "Last 30 days" },
  { key: "last60", label: "Last 60 days" },
  { key: "last90", label: "Last 90 days" },
  { key: "week", label: "Current week" },
  { key: "last_month", label: "Last month" },
  { key: "month", label: "Current month" },
];

const pad = (n: number) => String(n).padStart(2, "0");
/** Local-time YYYY-MM-DD (toISOString would shift the day for timezones east of UTC). */
const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parse = (s: string) => {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d);
};
const fmt = (s: string) => parse(s).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

function rangeFor(key: Preset): { from: string; to: string } {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
  switch (key) {
    case "today":
      return { from: ymd(today), to: ymd(today) };
    case "yesterday": {
      const y = addDays(today, -1);
      return { from: ymd(y), to: ymd(y) };
    }
    case "last7":
      return { from: ymd(addDays(today, -6)), to: ymd(today) };
    case "last30":
      return { from: ymd(addDays(today, -29)), to: ymd(today) };
    case "last60":
      return { from: ymd(addDays(today, -59)), to: ymd(today) };
    case "last90":
      return { from: ymd(addDays(today, -89)), to: ymd(today) };
    case "week": {
      // Monday to today.
      const monday = addDays(today, -((today.getDay() + 6) % 7));
      return { from: ymd(monday), to: ymd(today) };
    }
    case "last_month": {
      const first = new Date(today.getFullYear(), today.getMonth() - 1, 1);
      const last = new Date(today.getFullYear(), today.getMonth(), 0);
      return { from: ymd(first), to: ymd(last) };
    }
    case "month":
      return { from: ymd(new Date(today.getFullYear(), today.getMonth(), 1)), to: ymd(today) };
  }
}

export function DateRangeFilter({ from, to, range }: { from?: string; to?: string; range?: string }) {
  const [open, setOpen] = useState(false);
  const [custom, setCustom] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const fromRef = useRef<HTMLInputElement>(null);
  const toRef = useRef<HTMLInputElement>(null);
  const rangeRef = useRef<HTMLInputElement>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  const [pos, setPos] = useState<MenuPosition>({ top: 0, left: 0, maxHeight: 420 });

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

  const preset = PRESETS.find((p) => p.key === range);
  const label = preset ? preset.label : from || to ? `${from ? fmt(from) : "…"} – ${to ? fmt(to) : "…"}` : "All time";
  const active = !!(from || to);

  /** Put the chosen range into the form's fields and run the filter. */
  function apply(next: { from: string; to: string; range: string }) {
    if (fromRef.current) fromRef.current.value = next.from;
    if (toRef.current) toRef.current.value = next.to;
    if (rangeRef.current) rangeRef.current.value = next.range;
    setOpen(false);
    setCustom(false);
    fromRef.current?.form?.requestSubmit();
  }

  return (
    <div className="drf" ref={rootRef}>
      <input ref={fromRef} type="hidden" name="from" defaultValue={from ?? ""} />
      <input ref={toRef} type="hidden" name="to" defaultValue={to ?? ""} />
      <input ref={rangeRef} type="hidden" name="range" defaultValue={range ?? ""} />
      <button
        ref={btnRef}
        type="button"
        className={`drf-btn${active ? " is-active" : ""}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => {
          // The whole list fits on screen (opens upward when there's more room above).
          if (btnRef.current) setPos(menuPosition(btnRef.current));
          setOpen((v) => !v);
        }}
      >
        <Icon name="calendar" size={14} />
        <span>{label}</span>
        <Icon name="chevronDown" size={12} />
      </button>
      {open && (
        <div className="drf-menu" role="listbox" aria-label="Date range" style={{ top: pos.top, bottom: pos.bottom, left: pos.left, maxHeight: pos.maxHeight }}>
          <button type="button" role="option" aria-selected={!active} className={!active ? "is-current" : ""} onClick={() => apply({ from: "", to: "", range: "" })}>
            All time
          </button>
          {PRESETS.map((p) => (
            <button type="button" role="option" aria-selected={range === p.key} key={p.key} className={range === p.key ? "is-current" : ""} onClick={() => apply({ ...rangeFor(p.key), range: p.key })}>
              {p.label}
            </button>
          ))}
          <button
            type="button"
            role="option"
            aria-selected={active && !preset}
            className={`drf-custom${active && !preset ? " is-current" : ""}`}
            onClick={() => {
              setOpen(false);
              setCustom(true);
            }}
          >
            <Icon name="calendar" size={13} /> Custom range…
          </button>
        </div>
      )}
      <Modal open={custom} onClose={() => setCustom(false)} title="Select date range">
        <RangeCalendar initialFrom={from} initialTo={to} onCancel={() => setCustom(false)} onApply={(f, t) => apply({ from: f, to: t, range: "custom" })} />
      </Modal>
    </div>
  );
}

function RangeCalendar({ initialFrom, initialTo, onApply, onCancel }: { initialFrom?: string; initialTo?: string; onApply: (from: string, to: string) => void; onCancel: () => void }) {
  const start0 = initialFrom || null;
  const [view, setView] = useState(() => {
    const base = initialFrom ? parse(initialFrom) : new Date();
    return new Date(base.getFullYear(), base.getMonth(), 1);
  });
  const [start, setStart] = useState<string | null>(start0);
  const [end, setEnd] = useState<string | null>(initialTo || null);
  const todayStr = ymd(new Date());

  // Monday-first grid for the viewed month.
  const first = new Date(view.getFullYear(), view.getMonth(), 1);
  const lead = (first.getDay() + 6) % 7;
  const days = new Date(view.getFullYear(), view.getMonth() + 1, 0).getDate();
  const cells: (string | null)[] = [...Array(lead).fill(null), ...Array.from({ length: days }, (_, i) => ymd(new Date(view.getFullYear(), view.getMonth(), i + 1)))];

  function pick(day: string) {
    if (!start || (start && end)) {
      setStart(day);
      setEnd(null);
    } else if (day < start) {
      setStart(day);
    } else {
      setEnd(day);
    }
  }
  const inRange = (day: string) => !!start && !!end && day > start && day < end;

  return (
    <div className="drf-cal">
      <div className="drf-cal-head">
        <button type="button" className="icon-btn" aria-label="Previous month" onClick={() => setView(new Date(view.getFullYear(), view.getMonth() - 1, 1))}>
          <Icon name="chevronLeft" size={14} />
        </button>
        <b>{view.toLocaleDateString("en-GB", { month: "long", year: "numeric" })}</b>
        <button type="button" className="icon-btn" aria-label="Next month" onClick={() => setView(new Date(view.getFullYear(), view.getMonth() + 1, 1))}>
          <Icon name="chevronRight" size={14} />
        </button>
      </div>
      <div className="drf-cal-grid drf-cal-dow">
        {["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"].map((d) => (
          <span key={d}>{d}</span>
        ))}
      </div>
      <div className="drf-cal-grid">
        {cells.map((day, i) =>
          day ? (
            <button
              type="button"
              key={day}
              className={`drf-day${day === start || day === end ? " is-edge" : ""}${inRange(day) ? " is-in" : ""}${day === todayStr ? " is-today" : ""}`}
              onClick={() => pick(day)}
              aria-pressed={day === start || day === end}
            >
              {Number(day.slice(8))}
            </button>
          ) : (
            <span key={`b${i}`} />
          ),
        )}
      </div>
      <div className="drf-cal-sum">
        <div>
          <small>From</small>
          <b>{start ? fmt(start) : "Pick a day"}</b>
        </div>
        <div>
          <small>To</small>
          <b>{end ? fmt(end) : start ? "Pick an end day (or same day)" : "—"}</b>
        </div>
      </div>
      <div className="drf-cal-actions">
        <button type="button" className="btn btn-secondary btn-sm" onClick={onCancel}>
          Cancel
        </button>
        <button type="button" className="btn btn-gold btn-sm" disabled={!start} onClick={() => start && onApply(start, end ?? start)}>
          Apply range
        </button>
      </div>
    </div>
  );
}
