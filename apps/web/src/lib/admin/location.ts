import { cookies } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { COUNTRY_OPTIONS } from "@/lib/currency";

// The location picked in the admin top bar. It is kept in a cookie so every
// admin page can read it on the server and narrow its data to that place.
// Country is matched exactly (profiles.country); state and city are matched
// by text against a creator's profile location / a brand's headquarters,
// because only the country is stored as a separate field on an account.

import { ADMIN_LOCATION_COOKIE, SALES_LOCATION_COOKIE } from "@/lib/admin/location-cookie";
export { ADMIN_LOCATION_COOKIE, SALES_LOCATION_COOKIE };
const NO_MATCH = "00000000-0000-0000-0000-000000000000";

export interface AdminLocation {
  country: string;
  state: string;
  city: string;
}

export function parseAdminLocation(raw: string | undefined | null): AdminLocation | null {
  if (!raw) return null;
  const [country = "", state = "", city = ""] = decodeURIComponent(raw).split("|");
  if (!COUNTRY_OPTIONS.some((c) => c.code === country)) return null;
  return { country, state: state.slice(0, 80), city: city.slice(0, 80) };
}

export async function getAdminLocation(): Promise<AdminLocation | null> {
  return parseAdminLocation((await cookies()).get(ADMIN_LOCATION_COOKIE)?.value);
}

/** The location picked in the Sales Team top bar. */
export async function getSalesLocation(): Promise<AdminLocation | null> {
  return parseAdminLocation((await cookies()).get(SALES_LOCATION_COOKIE)?.value);
}

export interface LocationScope {
  location: AdminLocation | null;
  /** Exact match on profiles.country (null = no location picked). */
  country: string | null;
  /** When a state or city is picked: the profiles whose location text matches (null = not narrowed that far). */
  ids: string[] | null;
}

const clean = (s: string) => s.replace(/[%,()*\\]/g, " ").trim();

/** The scope the open admin page should apply to people (profiles) and, through them, to their money and work. */
export async function getLocationScope(): Promise<LocationScope> {
  const location = await getAdminLocation();
  if (!location) return { location: null, country: null, ids: null };
  if (!location.state && !location.city) return { location, country: location.country, ids: null };

  const supabase = await createClient();
  const state = clean(location.state);
  const city = clean(location.city);
  let creators = supabase.from("creator_profiles").select("profile_id").limit(300);
  let brands = supabase.from("brand_profiles").select("profile_id").limit(300);
  if (state) {
    creators = creators.ilike("location", `%${state}%`);
    brands = brands.ilike("headquarters", `%${state}%`);
  }
  if (city) {
    creators = creators.ilike("location", `%${city}%`);
    brands = brands.ilike("headquarters", `%${city}%`);
  }
  const [{ data: c }, { data: b }] = await Promise.all([creators, brands]);
  const ids = Array.from(new Set([...(c ?? []).map((r) => r.profile_id as string), ...(b ?? []).map((r) => r.profile_id as string)]));
  return { location, country: location.country, ids: ids.length ? ids : [NO_MATCH] };
}

/** Intersect an id filter that is already in use (e.g. a name search) with the location's ids. */
export function intersectIds(a: string[] | null, b: string[] | null): string[] | null {
  if (!a) return b;
  if (!b) return a;
  const set = new Set(b);
  const both = a.filter((x) => set.has(x));
  return both.length ? both : [NO_MATCH];
}
