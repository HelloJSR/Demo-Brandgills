import "server-only";
import { after } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import type { LatLng } from "@/lib/geo-distance";

// Place name → coordinates, for the creator's own city and every campaign
// location. Order: (1) a built-in table of big cities (instant, no network),
// (2) the geo_cache table (migration 0055), (3) OpenStreetMap Nominatim —
// the same provider the campaign-location autocomplete already uses. Nominatim
// allows ~1 request/second, so lookups run one at a time, only a few per page
// view, and the rest finish after the response is sent; every result is cached
// so each place is looked up once, ever.

const KNOWN: { names: string[]; lat: number; lng: number }[] = [
  { names: ["delhi", "new delhi", "ncr", "delhi ncr"], lat: 28.6139, lng: 77.209 },
  { names: ["mumbai", "bombay", "navi mumbai"], lat: 19.076, lng: 72.8777 },
  { names: ["bengaluru", "bangalore"], lat: 12.9716, lng: 77.5946 },
  { names: ["hyderabad", "secunderabad"], lat: 17.385, lng: 78.4867 },
  { names: ["chennai", "madras"], lat: 13.0827, lng: 80.2707 },
  { names: ["kolkata", "calcutta"], lat: 22.5726, lng: 88.3639 },
  { names: ["pune"], lat: 18.5204, lng: 73.8567 },
  { names: ["ahmedabad"], lat: 23.0225, lng: 72.5714 },
  { names: ["surat"], lat: 21.1702, lng: 72.8311 },
  { names: ["jaipur"], lat: 26.9124, lng: 75.7873 },
  { names: ["lucknow"], lat: 26.8467, lng: 80.9462 },
  { names: ["kanpur"], lat: 26.4499, lng: 80.3319 },
  { names: ["nagpur"], lat: 21.1458, lng: 79.0882 },
  { names: ["indore"], lat: 22.7196, lng: 75.8577 },
  { names: ["bhopal"], lat: 23.2599, lng: 77.4126 },
  { names: ["patna"], lat: 25.5941, lng: 85.1376 },
  { names: ["gurugram", "gurgaon"], lat: 28.4595, lng: 77.0266 },
  { names: ["noida"], lat: 28.5355, lng: 77.391 },
  { names: ["ghaziabad"], lat: 28.6692, lng: 77.4538 },
  { names: ["faridabad"], lat: 28.4089, lng: 77.3178 },
  { names: ["chandigarh"], lat: 30.7333, lng: 76.7794 },
  { names: ["ludhiana"], lat: 30.901, lng: 75.8573 },
  { names: ["amritsar"], lat: 31.634, lng: 74.8723 },
  { names: ["dehradun"], lat: 30.3165, lng: 78.0322 },
  { names: ["agra"], lat: 27.1767, lng: 78.0081 },
  { names: ["varanasi", "banaras"], lat: 25.3176, lng: 82.9739 },
  { names: ["kochi", "cochin"], lat: 9.9312, lng: 76.2673 },
  { names: ["thiruvananthapuram", "trivandrum"], lat: 8.5241, lng: 76.9366 },
  { names: ["coimbatore"], lat: 11.0168, lng: 76.9558 },
  { names: ["visakhapatnam", "vizag"], lat: 17.6868, lng: 83.2185 },
  { names: ["bhubaneswar"], lat: 20.2961, lng: 85.8245 },
  { names: ["guwahati"], lat: 26.1445, lng: 91.7362 },
  { names: ["goa", "panaji"], lat: 15.4909, lng: 73.8278 },
  { names: ["udaipur"], lat: 24.5854, lng: 73.7125 },
  { names: ["jodhpur"], lat: 26.2389, lng: 73.0243 },
  { names: ["ranchi"], lat: 23.3441, lng: 85.3096 },
  { names: ["raipur"], lat: 21.2514, lng: 81.6296 },
  { names: ["srinagar"], lat: 34.0837, lng: 74.7973 },
  { names: ["dubai"], lat: 25.2048, lng: 55.2708 },
  { names: ["abu dhabi"], lat: 24.4539, lng: 54.3773 },
  { names: ["sharjah"], lat: 25.3463, lng: 55.4209 },
  { names: ["ajman"], lat: 25.4052, lng: 55.5136 },
  { names: ["riyadh"], lat: 24.7136, lng: 46.6753 },
  { names: ["jeddah"], lat: 21.4858, lng: 39.1925 },
  { names: ["london"], lat: 51.5072, lng: -0.1276 },
  { names: ["manchester"], lat: 53.4808, lng: -2.2426 },
  { names: ["new york", "new york city"], lat: 40.7128, lng: -74.006 },
  { names: ["los angeles"], lat: 34.0522, lng: -118.2437 },
  { names: ["toronto"], lat: 43.6532, lng: -79.3832 },
  { names: ["singapore"], lat: 1.3521, lng: 103.8198 },
];

function knownPlace(text: string): LatLng | null {
  const lower = text.toLowerCase();
  const segments = lower.split(",").map((s) => s.trim()).filter(Boolean);
  for (const seg of segments) {
    const hit = KNOWN.find((k) => k.names.includes(seg));
    if (hit) return { lat: hit.lat, lng: hit.lng };
  }
  // "Connaught Place Delhi", "Delhi NCR" … a known name as a whole word.
  for (const k of KNOWN) {
    if (k.names.some((n) => new RegExp(`(^|[^a-z])${n.replace(/ /g, "\\s+")}([^a-z]|$)`).test(lower))) return { lat: k.lat, lng: k.lng };
  }
  return null;
}

const cacheKey = (text: string, country?: string | null) => `${text.trim().toLowerCase()}${country ? `|${country.toLowerCase()}` : ""}`;

async function nominatim(text: string, country?: string | null): Promise<{ hit: LatLng | null; ok: boolean }> {
  try {
    const url = new URL("https://nominatim.openstreetmap.org/search");
    url.searchParams.set("format", "jsonv2");
    url.searchParams.set("q", text);
    url.searchParams.set("limit", "1");
    if (country) url.searchParams.set("countrycodes", country.toLowerCase());
    const res = await fetch(url, { headers: { "User-Agent": "BrandGills-NearbyCampaigns/1.0", "Accept-Language": "en" }, signal: AbortSignal.timeout(3500), cache: "no-store" });
    if (!res.ok) return { hit: null, ok: false };
    const rows = (await res.json()) as { lat: string; lon: string }[];
    const r = rows[0];
    return { hit: r ? { lat: Number(r.lat), lng: Number(r.lon) } : null, ok: true };
  } catch {
    return { hit: null, ok: false };
  }
}

const pause = () => new Promise((r) => setTimeout(r, 1100)); // Nominatim: one request per second

/**
 * Coordinates for each place text (null = couldn't be placed). `country`
 * narrows the search to that country (used for the creator's own city).
 * At most `budgetMs` is spent on the network per call; places still unresolved
 * are looked up after the response and will be there next time.
 */
export async function resolvePlaces(texts: string[], country?: string | null, budgetMs = 3500): Promise<Map<string, LatLng | null>> {
  const out = new Map<string, LatLng | null>();
  const pending: string[] = [];
  for (const t of Array.from(new Set(texts.map((x) => x.trim()).filter(Boolean)))) {
    const known = knownPlace(t);
    if (known) out.set(t, known);
    else pending.push(t);
  }
  if (!pending.length) return out;

  const admin = createAdminClient();
  let cacheOk = true;
  const cached = new Map<string, LatLng | null>();
  try {
    const { data, error } = await admin.from("geo_cache").select("query_key, lat, lng").in("query_key", pending.map((t) => cacheKey(t, country)));
    if (error) cacheOk = false;
    for (const r of data ?? []) cached.set(r.query_key, r.lat != null && r.lng != null ? { lat: r.lat, lng: r.lng } : null);
  } catch {
    cacheOk = false;
  }

  const todo: string[] = [];
  for (const t of pending) {
    const k = cacheKey(t, country);
    if (cached.has(k)) out.set(t, cached.get(k) ?? null);
    else {
      out.set(t, null);
      todo.push(t);
    }
  }
  if (!todo.length) return out;

  const lookup = async (t: string) => {
    const { hit, ok } = await nominatim(t, country);
    if (ok && cacheOk) {
      try {
        await admin.from("geo_cache").upsert({ query_key: cacheKey(t, country), lat: hit?.lat ?? null, lng: hit?.lng ?? null, label: t.slice(0, 200), updated_at: new Date().toISOString() });
      } catch {
        /* the cache is best-effort */
      }
    }
    return hit;
  };

  const started = Date.now();
  const rest: string[] = [];
  for (const t of todo) {
    if (Date.now() - started > budgetMs) {
      rest.push(t);
      continue;
    }
    out.set(t, await lookup(t));
    await pause();
  }
  if (rest.length) {
    try {
      after(async () => {
        for (const t of rest) {
          await lookup(t);
          await pause();
        }
      });
    } catch {
      /* not inside a request — skip */
    }
  }
  return out;
}
