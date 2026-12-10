import { createClient } from "@/lib/supabase/server";
import type { LocationScope } from "@/lib/admin/location";

// Narrows an admin query to the location picked in the top bar (Admin → top bar → location).
// Rows that belong to a person are matched through that person: their country (a join on
// profiles, so no id list is needed) and, when a state or city is picked, their id.
// Typed loosely on purpose: Supabase's query types get too deep to follow through a generic helper.

type Narrowable = { eq: (c: string, v: string) => unknown; in: (c: string, v: string[]) => unknown };

/** The columns to select, plus the join that lets the rows be filtered by their owner's country. */
export function geoCols<C extends string>(cols: C, join: string, geo: LocationScope): C {
  return geo.country ? ((cols + ", " + join) as C) : cols;
}

/**
 * Filter by the owner's country (`countryCol`, e.g. "profiles.country") and, for a state / city,
 * by the owner's id (`idCol`, e.g. "profile_id"). A no-op when no location is picked.
 */
export function geoWhere<Q>(query: Q, geo: LocationScope, countryCol: string, idCol: string): Q {
  let out = query as unknown as Narrowable;
  if (geo.country) out = out.eq(countryCol, geo.country) as Narrowable;
  if (geo.ids) out = out.in(idCol, geo.ids) as Narrowable;
  return out as unknown as Q;
}

/** Same, for a table of people (profiles): their own country and id. */
export function geoPeople<Q>(query: Q, geo: LocationScope): Q {
  return geoWhere(query, geo, "country", "id");
}

/** The ids of the people in the picked place (null = no location picked). For lists keyed by a person that can't be joined. */
export async function idsInScope(geo: LocationScope): Promise<string[] | null> {
  if (!geo.country && !geo.ids) return null;
  if (!geo.country) return geo.ids;
  const supabase = await createClient();
  let people = supabase.from("profiles").select("id").eq("country", geo.country).limit(1000);
  if (geo.ids) people = people.in("id", geo.ids);
  const ids = ((await people).data ?? []).map((r) => r.id as string);
  return ids.length ? ids : ["00000000-0000-0000-0000-000000000000"];
}

/** Shorthand for the most common shape: rows owned by one profile through a single `profile_id`-style column. */
export const OWNER_JOIN = "profiles!inner(country)";
/** withdrawal_requests links to profiles twice (creator_id, processed_by): name the creator link. */
export const WITHDRAWAL_OWNER_JOIN = "profiles!withdrawal_requests_creator_id_fkey!inner(country)";
