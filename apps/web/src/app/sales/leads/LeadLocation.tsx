"use client";

import { useState } from "react";
import { COUNTRY_OPTIONS } from "@/lib/currency";
import { STATES_BY_COUNTRY, citiesOf, regionLabelOf } from "@/lib/geo-regions";

// Country → state / emirate / province → city, each following the country picked:
// a country with its own divisions gets a list of them (and the popular cities of the
// one chosen), any other country gets free text. Cities can always be typed.
export function LeadLocation({ country: country0 = "", state: state0 = "", city: city0 = "" }: { country?: string; state?: string; city?: string }) {
  const [country, setCountry] = useState(country0);
  const [state, setState] = useState(state0);
  const [city, setCity] = useState(city0);

  const states = country ? (STATES_BY_COUNTRY[country] ?? []) : [];
  const cities = country && state ? citiesOf(country, state) : [];
  const regionLabel = regionLabelOf(country);
  // A one-region country (Singapore) has nothing to choose.
  const single = states.length === 1;
  const [otherCity, setOtherCity] = useState(false);
  const cityList = single ? citiesOf(country, states[0]) : cities;
  // A city typed earlier that isn't in the list opens as "Other city".
  const cityIsOther = cityList.length > 0 && (otherCity || (city !== "" && !cityList.includes(city)));

  return (
    <div className="input-row sl-loc">
      <div className="field">
        <label htmlFor="country">Country</label>
        <select
          id="country"
          name="country"
          value={country}
          onChange={(e) => {
            setCountry(e.target.value);
            setState("");
            setCity("");
            setOtherCity(false);
          }}
        >
          <option value="">Select country</option>
          {COUNTRY_OPTIONS.map((c) => (
            <option key={c.code} value={c.code}>
              {c.label}
            </option>
          ))}
        </select>
      </div>
      {!single && (
        <div className="field">
          <label htmlFor="state">{regionLabel}</label>
          {states.length > 0 ? (
            <select
              id="state"
              name="state"
              value={state}
              onChange={(e) => {
                setState(e.target.value);
                setCity("");
                setOtherCity(false);
              }}
            >
              <option value="">Select {regionLabel.toLowerCase()}</option>
              {states.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          ) : (
            <input id="state" name="state" maxLength={80} value={state} onChange={(e) => setState(e.target.value)} placeholder={country ? "Optional" : "Pick a country first"} disabled={!country} />
          )}
        </div>
      )}
      <div className="field">
        <label htmlFor="city">City</label>
        {/* A real list (a browser's own suggestion list doesn't show on every phone and browser), with "Other city" to type one. */}
        {cityList.length > 0 ? (
          <>
            <select
              id="city"
              name={cityIsOther ? undefined : "city"}
              value={cityIsOther ? "__other" : city}
              onChange={(e) => {
                if (e.target.value === "__other") {
                  setOtherCity(true);
                  setCity("");
                } else {
                  setOtherCity(false);
                  setCity(e.target.value);
                }
              }}
            >
              <option value="">Select city</option>
              {cityList.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
              <option value="__other">Other city…</option>
            </select>
            {cityIsOther && <input name="city" maxLength={80} value={city} onChange={(e) => setCity(e.target.value)} placeholder="Type the city" aria-label="City" autoFocus style={{ marginTop: 8 }} />}
          </>
        ) : (
          <input id="city" name="city" maxLength={80} value={city} onChange={(e) => setCity(e.target.value)} placeholder={country ? (states.length && !state ? `Pick a ${regionLabel.toLowerCase()} first, or type` : "Type the city") : "Pick a country first"} disabled={!country} />
        )}
      </div>
      {single && <input type="hidden" name="state" value={states[0]} />}
    </div>
  );
}
