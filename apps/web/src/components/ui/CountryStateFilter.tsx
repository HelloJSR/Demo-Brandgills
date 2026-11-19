"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Icon } from "@/components/icons/Icon";
import { COUNTRY_OPTIONS } from "@/lib/currency";
import { REGIONS, STATES_BY_COUNTRY, citiesOf, countryName, type Region } from "@/lib/geo-regions";

export interface LocationValue {
  country: string;
  state: string;
  city: string;
}

export const ALL_LOCATIONS: LocationValue = { country: "", state: "", city: "" };

/** Short label for the trigger and filter chips. */
export function locationLabel(v: LocationValue): string {
  if (!v.country) return "All Locations";
  if (v.city) return `${v.city}, ${v.state}`;
  if (v.state) return `${v.state}, ${countryName(v.country)}`;
  return countryName(v.country);
}

interface Option {
  value: string;
  label: string;
  count: number;
}

const byCountThenLabel = (a: Option, b: Option) => b.count - a.count || a.label.localeCompare(b.label);

function tally(keys: (string | null)[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const k of keys) if (k) m.set(k, (m.get(k) ?? 0) + 1);
  return m;
}

/** One location dropdown: country → state → popular city. `regions` are the parsed locations of the items being filtered (for counts). */
export function CountryStateFilter({ regions, value, onChange, hideCounts }: { regions: Region[]; value: LocationValue; onChange: (next: LocationValue) => void; /** No per-place counts (and no greyed-out empty places) — for pickers that aren't filtering a visible list. */ hideCounts?: boolean }) {
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState<{ country: string; state: string } | null>(null);
  const [query, setQuery] = useState("");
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

  const countryCounts = useMemo(() => tally(regions.map((r) => r.country)), [regions]);
  const stateCounts = useMemo(() => tally(regions.map((r) => (r.country && r.state ? `${r.country}|${r.state}` : null))), [regions]);
  const cityCounts = useMemo(() => tally(regions.map((r) => (r.country && r.state && r.city ? `${r.country}|${r.state}|${r.city}` : null))), [regions]);

  const countryOptions = useMemo(
    () => COUNTRY_OPTIONS.map((c) => ({ value: c.code, label: c.label, count: countryCounts.get(c.code) ?? 0 })).sort(byCountThenLabel),
    [countryCounts],
  );
  const statesOf = (c: string): Option[] =>
    (STATES_BY_COUNTRY[c] ?? []).map((s) => ({ value: s, label: s, count: stateCounts.get(`${c}|${s}`) ?? 0 })).sort(byCountThenLabel);
  const citiesIn = (c: string, s: string): Option[] =>
    citiesOf(c, s).map((city) => ({ value: city, label: city, count: cityCounts.get(`${c}|${s}|${city}`) ?? 0 })).sort(byCountThenLabel);
  const hasStates = (c: string) => (STATES_BY_COUNTRY[c]?.length ?? 0) > 0;
  const hasCities = (c: string, s: string) => citiesOf(c, s).length > 1;

  const toggleOpen = () => {
    if (!open) {
      setQuery("");
      if (value.state && hasCities(value.country, value.state)) setAt({ country: value.country, state: value.state });
      else if (value.country && hasStates(value.country)) setAt({ country: value.country, state: "" });
      else setAt(null);
    }
    setOpen((o) => !o);
  };
  const choose = (next: LocationValue) => {
    onChange(next);
    setOpen(false);
    setQuery("");
  };
  const go = (next: { country: string; state: string } | null) => {
    setAt(next);
    setQuery("");
  };

  const q = query.trim().toLowerCase();
  const isOn = (v: LocationValue) => v.country === value.country && v.state === value.state && v.city === value.city;

  const row = (key: string, text: string, rawCount: number | null, target: LocationValue, drill?: () => void) => {
    const count = hideCounts ? null : rawCount;
    const on = isOn(target);
    return (
      <button
        type="button"
        key={key}
        className={`custom-select-option loc-filter-option${on ? " selected" : ""}${count === 0 && !on ? " empty" : ""}`}
        onClick={drill ? () => { onChange(target); drill(); } : () => choose(target)}
      >
        {text}
        {count !== null && <em>{count}</em>}
        {on && <Icon name="check" size={13} className="loc-filter-tick" />}
        {drill && !on && <Icon name="chevronRight" size={13} className="loc-filter-tick" />}
      </button>
    );
  };
  const cityRow = (c: string, s: string, o: Option, withState = false) =>
    row(`${c}|${s}|${o.value}`, withState ? `${o.label}, ${s}` : o.label, o.count, { country: c, state: s, city: o.value });
  const stateRow = (c: string, o: Option, withCountry = false) =>
    row(`${c}|${o.value}`, withCountry ? `${o.label}, ${countryName(c)}` : o.label, o.count, { country: c, state: o.value, city: "" }, hasCities(c, o.value) && !withCountry ? () => go({ country: c, state: o.value }) : undefined);
  const heading = (text: string) => (
    <div key={`h-${text}`} className="loc-filter-head static">
      {text}
    </div>
  );

  // Search across every level below where the user is.
  const searchHits = (countries: string[]): ReactNode[] => {
    const states: ReactNode[] = [];
    const cities: ReactNode[] = [];
    for (const c of countries) {
      for (const s of statesOf(c)) {
        if (s.label.toLowerCase().includes(q)) states.push(stateRow(c, s, true));
        for (const city of citiesIn(c, s.value)) if (city.label.toLowerCase().includes(q)) cities.push(cityRow(c, s.value, city, true));
      }
    }
    return [...(states.length ? [heading("States"), ...states] : []), ...(cities.length ? [heading("Cities"), ...cities] : [])];
  };

  let body: ReactNode;
  let back: ReactNode = null;
  let placeholder = "Search country, state or city";
  if (at?.state) {
    const cities = citiesIn(at.country, at.state);
    const shown = q ? cities.filter((o) => o.label.toLowerCase().includes(q)) : cities;
    placeholder = "Search city";
    back = (
      <button type="button" className="loc-filter-back" onClick={() => go({ country: at.country, state: "" })}>
        <Icon name="chevronLeft" size={13} />
        {at.state}
      </button>
    );
    body = (
      <>
        {!q && row("all", `All of ${at.state}`, stateCounts.get(`${at.country}|${at.state}`) ?? 0, { country: at.country, state: at.state, city: "" })}
        {shown.length === 0 && <div className="loc-filter-empty">No matching city</div>}
        {shown.map((o) => cityRow(at.country, at.state, o))}
      </>
    );
  } else if (at) {
    const states = statesOf(at.country);
    placeholder = "Search state or city";
    back = (
      <button type="button" className="loc-filter-back" onClick={() => go(null)}>
        <Icon name="chevronLeft" size={13} />
        {countryName(at.country)}
      </button>
    );
    const hits = q ? searchHits([at.country]) : [];
    body = q ? (
      hits.length ? hits : <div className="loc-filter-empty">No matching state or city</div>
    ) : (
      <>
        {row("all", `All of ${countryName(at.country)}`, countryCounts.get(at.country) ?? 0, { country: at.country, state: "", city: "" })}
        {states.map((o) => stateRow(at.country, o))}
      </>
    );
  } else {
    const countries = q ? countryOptions.filter((c) => c.label.toLowerCase().includes(q)) : countryOptions;
    const hits = q ? searchHits(Object.keys(REGIONS)) : [];
    body = (
      <>
        {!q && row("all", "All Locations", null, { country: "", state: "", city: "" })}
        {q && countries.length > 0 && heading("Countries")}
        {countries.map((c) =>
          row(c.value, c.label, c.count, { country: c.value, state: "", city: "" }, hasStates(c.value) ? () => go({ country: c.value, state: "" }) : undefined),
        )}
        {hits}
        {q && countries.length === 0 && hits.length === 0 && <div className="loc-filter-empty">No matching location</div>}
      </>
    );
  }

  return (
    <div className="custom-select loc-filter" ref={rootRef}>
      <button type="button" className={`custom-select-trigger${value.country ? " has-value" : ""}`} onClick={toggleOpen} aria-expanded={open} aria-label="Location">
        <Icon name="globe" size={13} />
        <span>{locationLabel(value)}</span>
        <Icon name="chevronDown" size={13} />
      </button>
      {open && (
        <div className="custom-select-popover loc-filter-popover">
          {back}
          <label className="loc-filter-search">
            <Icon name="search" size={13} />
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={placeholder} aria-label={placeholder} autoFocus />
          </label>
          <div className="loc-filter-list">{body}</div>
        </div>
      )}
    </div>
  );
}
