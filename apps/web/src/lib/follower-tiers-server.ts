import "server-only";
import { cache } from "react";
import { createAdminClient } from "@/lib/supabase/admin";
import { DEFAULT_FOLLOWER_TIER_LIST, parseFollowerTiers, type FollowerTier } from "@/lib/follower-tiers";

// The influencer tiers as the admin set them (Admin → Influencer Tiers), kept in
// this server process for a short time like the other platform settings.
const TTL_MS = 30_000;
let memo: { at: number; value: Promise<FollowerTier[]> } | null = null;

export function invalidateFollowerTiers() {
  memo = null;
}

export const getFollowerTiers = cache(async (): Promise<FollowerTier[]> => {
  const now = Date.now();
  if (memo && now - memo.at < TTL_MS) return memo.value;
  const value = (async () => {
    const { data, error } = await createAdminClient().from("platform_settings").select("settings").eq("id", true).maybeSingle();
    if (error) return DEFAULT_FOLLOWER_TIER_LIST;
    return parseFollowerTiers((data?.settings as Record<string, unknown> | null)?.follower_tiers);
  })();
  memo = { at: now, value };
  return value;
});

/** How many campaigns use each tier (by its saved value). */
export async function tierUsage(): Promise<Record<string, number>> {
  const { data } = await createAdminClient().from("campaigns").select("follower_tier").not("follower_tier", "is", null).limit(20000);
  const out: Record<string, number> = {};
  for (const r of (data ?? []) as { follower_tier: string | null }[]) if (r.follower_tier) out[r.follower_tier] = (out[r.follower_tier] ?? 0) + 1;
  return out;
}
