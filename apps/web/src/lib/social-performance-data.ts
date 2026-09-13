import { createClient } from "@/lib/supabase/server";

export interface EngagementSnapshot {
  platform: string;
  followers: number;
  engagement: number;
  captured_at: string;
}

/** Up to a year of engagement history — tracking only started once this
    feature shipped, so a brand-new account will just have one point until
    more syncs happen over time. */
export async function getEngagementSnapshots(creatorId: string): Promise<EngagementSnapshot[]> {
  const supabase = await createClient();
  const oneYearAgo = new Date();
  oneYearAgo.setFullYear(oneYearAgo.getFullYear() - 1);

  const { data } = await supabase
    .from("social_engagement_snapshots")
    .select("platform, followers, engagement, captured_at")
    .eq("creator_id", creatorId)
    .gte("captured_at", oneYearAgo.toISOString())
    .order("captured_at", { ascending: true });

  return data ?? [];
}
