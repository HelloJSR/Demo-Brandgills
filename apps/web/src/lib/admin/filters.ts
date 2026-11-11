import { createClient } from "@/lib/supabase/server";
import { sanitizeSearch } from "@/lib/admin/data";

// Shared helpers for the admin list filters: find people by name, and turn
// min / max amounts typed in the currency on show into stored (INR) values.

/** An id that matches nothing — makes an `in` filter return no rows when a search finds nobody. */
export const NO_MATCH = "00000000-0000-0000-0000-000000000000";

/** Profile ids whose name, business, username or mobile contains the text (null = no search typed). */
export async function matchProfileIds(raw: string | undefined): Promise<string[] | null> {
  const q = sanitizeSearch(raw);
  if (!q) return null;
  const supabase = await createClient();
  const { data } = await supabase
    .from("profiles")
    .select("id")
    .or(`full_name.ilike.%${q}%,business_name.ilike.%${q}%,username.ilike.%${q}%,mobile.ilike.%${q}%`)
    .limit(500);
  const ids = (data ?? []).map((r) => r.id as string);
  return ids.length ? ids : [NO_MATCH];
}

/** Collaboration ids where any of these profiles is the brand or the creator. */
export async function collabIdsForProfiles(profileIds: string[]): Promise<string[]> {
  const supabase = await createClient();
  const list = profileIds.join(",");
  const { data } = await supabase.from("collaborations").select("id").or(`brand_id.in.(${list}),creator_id.in.(${list})`).limit(5000);
  const ids = (data ?? []).map((r) => r.id as string);
  return ids.length ? ids : [NO_MATCH];
}

/** An amount typed in the currency on show, as stored INR (null when blank or invalid). */
export function amountParam(raw: string | undefined, fromAdmin: (amount: number) => number): number | null {
  if (!raw?.trim()) return null;
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 ? fromAdmin(n) : null;
}
