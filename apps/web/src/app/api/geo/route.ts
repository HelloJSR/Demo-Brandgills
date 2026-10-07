import { NextResponse } from "next/server";
import { City, State } from "country-state-city";

// Country → states → cities for the location dropdowns. Static reference data
// (nothing a user typed is stored or echoed), so it is cached hard.
//   /api/geo?country=IN           → { states: [{ code, name }], cities: [] }
//                                   (cities = the country's cities when it has no states)
//   /api/geo?country=IN&state=MH  → { cities: ["Mumbai", …] }

const HEADERS = { "Cache-Control": "public, max-age=86400, s-maxage=604800, stale-while-revalidate=86400" };

const clean = (list: { name: string }[]) => [...new Set(list.map((c) => c.name.trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b));

export function GET(request: Request) {
  const url = new URL(request.url);
  const country = (url.searchParams.get("country") ?? "").toUpperCase().replace(/[^A-Z]/g, "").slice(0, 2);
  const state = (url.searchParams.get("state") ?? "").toUpperCase().replace(/[^A-Z0-9-]/g, "").slice(0, 10);
  if (!country) return NextResponse.json({ states: [], cities: [] }, { headers: HEADERS });

  if (state) {
    const inState = clean(City.getCitiesOfState(country, state));
    // Some countries list their cities only at country level (e.g. the UK): offer those, unless the list is huge.
    const fallback = inState.length ? [] : clean(City.getCitiesOfCountry(country) ?? []);
    return NextResponse.json({ cities: inState.length ? inState : fallback.length <= 5000 ? fallback : [] }, { headers: HEADERS });
  }
  const states = State.getStatesOfCountry(country)
    .map((s) => ({ code: s.isoCode, name: s.name }))
    .sort((a, b) => a.name.localeCompare(b.name));
  // A country without states: list its cities straight away.
  const cities = states.length ? [] : clean(City.getCitiesOfCountry(country) ?? []);
  return NextResponse.json({ states, cities }, { headers: HEADERS });
}
