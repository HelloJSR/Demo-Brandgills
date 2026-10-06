"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/icons/Icon";
import { DATE_RANGES, type DateRangeKey } from "@/lib/date-range";

// "All time ▾  [Apply]": pick a period (or a custom from–to), then Apply puts
// it in the URL (?range=…&from=…&to=…) so the server reloads the report for it.

export function DateRangeFilter({ basePath, range, from, to }: { basePath: string; range: DateRangeKey; from?: string; to?: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [sel, setSel] = useState<DateRangeKey>(range);
  const [start, setStart] = useState(from ?? "");
  const [end, setEnd] = useState(to ?? "");
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const label = sel === "custom" ? (start || end ? `${start || "…"} – ${end || "…"}` : "Custom range") : (DATE_RANGES.find((r) => r.key === sel)?.label ?? "All time");

  const apply = () => {
    const sp = new URLSearchParams();
    if (sel !== "all") sp.set("range", sel);
    if (sel === "custom") {
      if (start) sp.set("from", start);
      if (end) sp.set("to", end);
    }
    setOpen(false);
    const q = sp.toString();
    router.push(q ? `${basePath}?${q}` : basePath);
  };

  return (
    <div className="drf" ref={rootRef}>
      <button type="button" className="drf-trigger" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <Icon name="calendar" size={14} />
        <span>{label}</span>
        <Icon name="chevronDown" size={12} />
      </button>
      <button type="button" className="drf-apply" onClick={apply}>
        <Icon name="filter" size={13} /> Apply
      </button>

      {open && (
        <div className="drf-pop" role="listbox" aria-label="Date range">
          {DATE_RANGES.filter((r) => r.key !== "custom").map((r) => (
            <button type="button" role="option" aria-selected={sel === r.key} key={r.key} className={sel === r.key ? "active" : ""} onClick={() => setSel(r.key)}>
              {r.label}
            </button>
          ))}
          <div className="drf-sep" />
          <button type="button" role="option" aria-selected={sel === "custom"} className={sel === "custom" ? "active" : ""} onClick={() => setSel("custom")}>
            Custom range…
          </button>
          {sel === "custom" && (
            <div className="drf-custom">
              <label>
                <small>From</small>
                <input type="date" value={start} max={end || undefined} onChange={(e) => setStart(e.target.value)} />
              </label>
              <label>
                <small>To</small>
                <input type="date" value={end} min={start || undefined} onChange={(e) => setEnd(e.target.value)} />
              </label>
            </div>
          )}
          <button type="button" className="drf-pop-apply" onClick={apply}>
            Apply
          </button>
        </div>
      )}
    </div>
  );
}
