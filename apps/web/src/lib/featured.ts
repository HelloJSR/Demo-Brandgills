import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";

// Featured creators and brands, picked by the admin (Admin → Featured; a user's
// page → Visibility & badges; All Users → bulk Feature). Featured creators lead
// the brands' Find Creators list, featured brands' campaigns lead the creators'
// Find Collaborations list, in the admin's order: position 1 first, then the
// ones without a position. Brands' flag and every position come with migration
// 0112; before it, only creators can be featured and the order is the list's own.

export type FeaturedKind = "creator" | "brand";

export interface FeaturedEntry {
  id: string;
  kind: FeaturedKind;
  /** 1 = first; null = after the numbered ones. */
  rank: number | null;
}

const TABLE: Record<FeaturedKind, string> = { creator: "creator_profiles", brand: "brand_profiles" };

async function featuredOf(kind: FeaturedKind): Promise<FeaturedEntry[]> {
  const db = createAdminClient();
  const ranked = await db.from(TABLE[kind]).select("profile_id, featured_rank").eq("featured", true).limit(1000);
  if (!ranked.error) return ((ranked.data ?? []) as { profile_id: string; featured_rank: number | null }[]).map((r) => ({ id: r.profile_id, kind, rank: r.featured_rank ?? null }));
  if (kind === "brand") return [];
  const plain = await db.from(TABLE[kind]).select("profile_id").eq("featured", true).limit(1000);
  return ((plain.data ?? []) as { profile_id: string }[]).map((r) => ({ id: r.profile_id, kind, rank: null }));
}

/** Every featured creator and brand, by id. */
export async function getFeatured(kinds: FeaturedKind[] = ["creator", "brand"]): Promise<Map<string, FeaturedEntry>> {
  const lists = await Promise.all(kinds.map(featuredOf));
  return new Map(lists.flat().map((e) => [e.id, e]));
}

/** Sort key: featured first, by position (none last), everyone else after. */
export function featuredOrder(entry: { rank: number | null } | null | undefined): number {
  if (!entry) return 10_000;
  return entry.rank ?? 1_000;
}

/** Puts featured items first in the admin's order; everything else keeps its own order. */
export function featuredFirst<T>(items: T[], entryOf: (item: T) => { rank: number | null } | null | undefined): T[] {
  return items
    .map((item, i) => ({ item, i, k: featuredOrder(entryOf(item)) }))
    .sort((a, b) => a.k - b.k || a.i - b.i)
    .map((x) => x.item);
}
