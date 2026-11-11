"use client";

import { useEffect, useMemo, useState } from "react";
import { COUNTRY_OPTIONS } from "@/lib/currency";
import { countryName, parseLocation } from "@/lib/geo-regions";

// Location pickers that follow the country: Country → State → City, all
// dropdowns. The data comes from /api/geo (static reference data), so every
// country has its own states and cities — nothing is typed in.

interface GeoState {
  code: string;
  name: string;
}
interface GeoData {
  states: GeoState[];
  cities: string[];
}

const cache = new Map<string, Promise<unknown>>();
function getJson<T>(url: string): Promise<T> {
  let p = cache.get(url) as Promise<T> | undefined;
  if (!p) {
    p = fetch(url).then((r) => (r.ok ? (r.json() as Promise<T>) : Promise.reject(new Error("geo")))) as Promise<T>;
    p.catch(() => cache.delete(url));
    cache.set(url, p);
  }
  return p;
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
const sameState = (a: string, b: string) => {
  const x = norm(a);
  const y = norm(b);
  return !!x && !!y && (x === y || x.startsWith(y) || y.startsWith(x));
};

/** States of the country, and the cities of the chosen state (or of the country when it has no states). */
function useGeo(country: string, stateName: string) {
  const [data, setData] = useState<GeoData>({ states: [], cities: [] });
  const [cities, setCities] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let live = true;
    setData({ states: [], cities: [] });
    if (!country) return;
    setLoading(true);
    getJson<GeoData>(`/api/geo?country=${country}`)
      .then((d) => {
        if (!live) return;
        setData(d);
        setFailed(false);
      })
      .catch(() => live && setFailed(true))
      .finally(() => live && setLoading(false));
    return () => {
      live = false;
    };
  }, [country]);

  const stateCode = data.states.find((s) => sameState(s.name, stateName))?.code ?? "";
  useEffect(() => {
    let live = true;
    if (!stateCode) {
      setCities(data.cities);
      return;
    }
    getJson<{ cities: string[] }>(`/api/geo?country=${country}&state=${encodeURIComponent(stateCode)}`)
      .then((d) => live && setCities(d.cities))
      .catch(() => live && setCities([]));
    return () => {
      live = false;
    };
  }, [country, stateCode, data.cities]);

  return { states: data.states, cities, loading, failed };
}

interface Picked {
  country: string;
  state: string;
  city: string;
}

const textOf = (p: Picked) => [p.city, p.state, p.country ? countryName(p.country) : ""].filter(Boolean).join(", ");

function Cascade({
  value,
  onChange,
  required,
  idPrefix,
  requireCity,
  hideCountry,
}: {
  value: Picked;
  onChange: (next: Picked) => void;
  required?: boolean;
  idPrefix: string;
  requireCity?: boolean;
  /** The country is fixed: only the state and city dropdowns show. */
  hideCountry?: boolean;
}) {
  const { states, cities, loading, failed } = useGeo(value.country, value.state);
  // A saved city / state that isn't in the list (older data) stays selectable.
  const cityOptions = value.city && !cities.some((c) => c.toLowerCase() === value.city.toLowerCase()) ? [value.city, ...cities] : cities;
  const stateOptions = value.state && states.length && !states.some((s) => sameState(s.name, value.state)) ? [{ code: "", name: value.state }, ...states] : states;
  // Show the list's own spelling for the saved state ("Abu Dhabi" → "Abu Dhabi Emirate").
  const stateValue = states.find((s) => sameState(s.name, value.state))?.name ?? value.state;

  return (
    <div className={`loc-grid${hideCountry ? " no-country" : ""}`}>
      {!hideCountry && (
      <div className="loc-cell">
        <select id={`${idPrefix}-country`} aria-label="Country" value={value.country} required={required} onChange={(e) => onChange({ country: e.target.value, state: "", city: "" })}>
          <option value="">Select country</option>
          {COUNTRY_OPTIONS.map((c) => (
            <option key={c.code} value={c.code}>
              {c.label}
            </option>
          ))}
        </select>
      </div>
      )}
      <div className="loc-cell">
        <select
          id={`${idPrefix}-state`}
          aria-label="State or region"
          value={stateValue}
          required={required && stateOptions.length > 0}
          disabled={!value.country || (stateOptions.length === 0 && !loading)}
          onChange={(e) => onChange({ ...value, state: e.target.value, city: "" })}
        >
          <option value="">{!value.country ? "Select country first" : loading ? "Loading…" : stateOptions.length ? "Select state / region" : "No states listed"}</option>
          {stateOptions.map((s) => (
            <option key={s.code || s.name} value={s.name}>
              {s.name}
            </option>
          ))}
        </select>
      </div>
      <div className="loc-cell">
        <select
          id={`${idPrefix}-city`}
          aria-label="City"
          value={value.city}
          required={requireCity && cityOptions.length > 0}
          disabled={!value.country || (stateOptions.length > 0 && !value.state) || cityOptions.length === 0}
          onChange={(e) => onChange({ ...value, city: e.target.value })}
        >
          <option value="">
            {!value.country ? "Select country first" : stateOptions.length > 0 && !value.state ? "Select state first" : cityOptions.length ? "Select city" : "No cities listed"}
          </option>
          {cityOptions.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
      </div>
      {failed && <div className="loc-err">Couldn&apos;t load places. Check your connection and reload.</div>}
    </div>
  );
}

/**
 * One location as a form field: stores "City, State, Country" in a hidden input
 * called `name`. An older saved value is kept as it is until the person changes a dropdown.
 */
export function LocationSelect({
  name,
  defaultValue,
  defaultCountry,
  required,
  requireCity,
  lockCountry,
  id = "loc",
  onChange,
}: {
  name: string;
  defaultValue?: string | null;
  /** ISO code to start from when nothing is saved yet (the person's own country). */
  defaultCountry?: string | null;
  required?: boolean;
  /** Also make the city mandatory (when the state has cities listed). */
  requireCity?: boolean;
  /** Keep the place inside `defaultCountry` (no country dropdown); a saved place in another country is cleared. */
  lockCountry?: boolean;
  id?: string;
  onChange?: (text: string) => void;
}) {
  const parsed = useMemo(() => parseLocation(defaultValue), [defaultValue]);
  const locked = !!(lockCountry && defaultCountry);
  const elsewhere = locked && !!parsed.country && parsed.country !== defaultCountry;
  const [picked, setPicked] = useState<Picked>(
    locked
      ? { country: defaultCountry!, state: elsewhere ? "" : (parsed.state ?? ""), city: elsewhere ? "" : (parsed.city ?? "") }
      : { country: parsed.country ?? defaultCountry ?? "", state: parsed.state ?? "", city: parsed.city ?? "" },
  );
  // A saved place outside the locked country isn't kept.
  const [touched, setTouched] = useState(elsewhere);
  const text = touched ? textOf(picked) : (defaultValue ?? "").trim() || textOf(picked);

  return (
    <>
      <input type="hidden" name={name} value={text} />
      <Cascade
        idPrefix={id}
        value={picked}
        required={required}
        requireCity={requireCity}
        hideCountry={locked}
        onChange={(next) => {
          setTouched(true);
          setPicked(next);
          onChange?.(textOf(next));
        }}
      />
    </>
  );
}

/** Pick a place from the dropdowns and add it to a list (audience cities, audience locations). */
export function LocationChips({
  name,
  initial = [],
  max,
  defaultCountry,
  addLabel = "Add",
  id = "chips",
  onChange,
}: {
  name: string;
  initial?: string[];
  max?: number;
  defaultCountry?: string | null;
  addLabel?: string;
  id?: string;
  onChange?: (items: string[]) => void;
}) {
  const [items, setItems] = useState<string[]>(initial);
  const [picked, setPicked] = useState<Picked>({ country: defaultCountry ?? "", state: "", city: "" });
  const [note, setNote] = useState<string | null>(null);
  const label = picked.city || picked.state || (picked.country ? countryName(picked.country) : "");
  const atMax = max !== undefined && items.length >= max;

  function commit(next: string[]) {
    setItems(next);
    onChange?.(next);
  }
  function add() {
    if (!label) return;
    if (items.some((x) => x.toLowerCase() === label.toLowerCase())) return setNote(`${label} is already added.`);
    if (atMax) return setNote(`You can add up to ${max}. Remove one to add another.`);
    commit([...items, label]);
    setPicked({ country: picked.country, state: "", city: "" });
    setNote(null);
  }

  return (
    <div className="loc-chips">
      <input type="hidden" name={name} value={items.join(",")} />
      {items.length > 0 && (
        <div className="chip-list">
          {items.map((it) => (
            <span className="chip chip-removable" key={it}>
              {it}
              <button type="button" aria-label={`Remove ${it}`} onClick={() => commit(items.filter((x) => x !== it))}>
                ×
              </button>
            </span>
          ))}
        </div>
      )}
      <Cascade
        idPrefix={id}
        value={picked}
        onChange={(next) => {
          setPicked(next);
          setNote(null);
        }}
      />
      <div className="loc-add-row">
        <button type="button" className="btn btn-secondary btn-sm" onClick={add} disabled={!label || atMax}>
          + {addLabel}
          {label ? ` “${label}”` : ""}
        </button>
        {note && <span className="loc-note">{note}</span>}
      </div>
    </div>
  );
}
