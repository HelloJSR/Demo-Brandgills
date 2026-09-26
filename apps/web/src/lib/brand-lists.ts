import "server-only";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

const RECENT_LIMIT = 20;
const TRENDING_DAYS = 14;

export interface BrandLists {
  shortlist: string[];
  recent: string[];
  /** creator id → trending score (distinct brands viewing + recent hires). */
  trending: Record<string, number>;
}

/** Shortlist, recently viewed and trending scores for discovery (migration 0047; empty without it). */
export async function getBrandLists(brandId: string): Promise<BrandLists> {
  const supabase = await createClient();
  const since = new Date(Date.now() - TRENDING_DAYS * 86_400_000).toISOString();
  const admin = createAdminClient();
  const [{ data: mine }, { data: views }, { data: hires }] = await Promise.all([
    supabase.from("brand_creator_lists").select("creator_id, list, updated_at").eq("brand_id", brandId).order("updated_at", { ascending: false }),
    // Across all brands — only ids and counts leave the server.
    admin.from("brand_creator_lists").select("creator_id, brand_id").eq("list", "viewed").gte("updated_at", since).limit(5000),
    admin.from("collaborations").select("creator_id").gte("created_at", since).neq("stage", "declined").limit(5000),
  ]);

  const trending: Record<string, number> = {};
  const seen = new Set<string>();
  for (const v of views ?? []) {
    const key = `${v.creator_id}:${v.brand_id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    trending[v.creator_id] = (trending[v.creator_id] ?? 0) + 1;
  }
  for (const h of hires ?? []) trending[h.creator_id] = (trending[h.creator_id] ?? 0) + 2;

  const rows = mine ?? [];
  return {
    shortlist: rows.filter((r) => r.list === "shortlist").map((r) => r.creator_id),
    recent: rows
      .filter((r) => r.list === "viewed")
      .slice(0, RECENT_LIMIT)
      .map((r) => r.creator_id),
    trending,
  };
}

/** Upserts a "viewed" row — called when a brand opens a creator's full profile. */
export async function recordCreatorView(brandId: string, creatorId: string) {
  const supabase = await createClient();
  await supabase
    .from("brand_creator_lists")
    .upsert({ brand_id: brandId, creator_id: creatorId, list: "viewed", updated_at: new Date().toISOString() }, { onConflict: "brand_id,list,creator_id" });
}
