import "server-only";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getPublicProfilesByIds } from "@/lib/collaboration-data";
import { tierForFollowers } from "@/lib/creator-stats";
import { getFollowerTiers } from "@/lib/follower-tiers-server";

// The audience of a Marketing Automation campaign: the creators a brand has
// already unlocked, narrowed by category and follower tier. A brand has no
// direct RLS read access to another user's profile or social rows, so the
// category and follower numbers are resolved with the admin client, the same
// way getPublicProfilesByIds does it, and only for creators it has unlocked.

export interface NetworkCreator {
  id: string;
  category: string | null;
  tier: string;
}

export async function getNetwork(brandId: string): Promise<NetworkCreator[]> {
  const supabase = await createClient();
  const { data: unlocks } = await supabase.from("creator_unlocks").select("creator_id").eq("brand_id", brandId);
  const ids = [...new Set((unlocks ?? []).map((u) => u.creator_id as string))];
  if (!ids.length) return [];

  const [profiles, { data: social }, tiers] = await Promise.all([getPublicProfilesByIds(ids), createAdminClient().from("social_accounts").select("creator_id, followers").in("creator_id", ids), getFollowerTiers()]);
  const followers = new Map<string, number>();
  for (const row of social ?? []) followers.set(row.creator_id, (followers.get(row.creator_id) ?? 0) + Number(row.followers ?? 0));

  return ids.map((id) => ({ id, category: profiles.get(id)?.category ?? null, tier: tierForFollowers(followers.get(id) ?? 0, tiers) }));
}

/** Empty filters mean "everyone"; within a filter any value matches, and both filters must match. */
export function filterNetwork(network: NetworkCreator[], categories: string[], tiers: string[]): NetworkCreator[] {
  return network.filter((c) => (!categories.length || (!!c.category && categories.includes(c.category))) && (!tiers.length || tiers.includes(c.tier)));
}
