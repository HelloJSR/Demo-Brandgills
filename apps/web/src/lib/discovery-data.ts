import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { totalFollowers, weightedEngagement, ratingSummary, type SocialAccountStat } from "@/lib/creator-stats";
import { getReviewsWithReviewers, getOnTimePostingRate } from "@/lib/media-kit-data";
import type { MediaKitData } from "@/components/creator/MediaKitContent";
import type { CreatorProfile, CreatorService } from "@brandgills/shared";
import type { DiscoveryCreator } from "@/lib/discovery-types";

export type { DiscoveryCreator } from "@/lib/discovery-types";

export async function getDiscoverableCreators(brandId: string): Promise<DiscoveryCreator[]> {
  const supabase = await createClient();
  const { data: profiles } = await supabase
    .from("creator_profiles")
    .select("profile_id, location, categories, languages, price_from, verified, avatar_url, availability")
    .eq("is_public", true)
    .limit(300);
  if (!profiles || profiles.length === 0) return [];

  const ids = profiles.map((p) => p.profile_id);
  // profiles is RLS-locked to "own row only" — a brand has no relationship
  // with these creators yet, so full_name/username has to come through the
  // admin client, deliberately scoped to non-financial columns.
  const admin = createAdminClient();
  const [{ data: baseProfiles }, { data: socials }, { data: unlocks }, { data: reviews }] = await Promise.all([
    admin.from("profiles").select("id, full_name, username").in("id", ids),
    supabase.from("social_accounts").select("creator_id, platform, followers, engagement").in("creator_id", ids),
    supabase.from("creator_unlocks").select("creator_id").eq("brand_id", brandId),
    supabase.from("reviews").select("reviewee_id, rating").in("reviewee_id", ids),
  ]);

  const baseById = new Map((baseProfiles ?? []).map((p) => [p.id, p]));
  const unlockedSet = new Set((unlocks ?? []).map((u) => u.creator_id));
  const socialsByCreator = new Map<string, SocialAccountStat[]>();
  for (const s of socials ?? []) {
    const arr = socialsByCreator.get(s.creator_id) ?? [];
    arr.push({ platform: s.platform, handle: null, followers: s.followers, engagement: s.engagement });
    socialsByCreator.set(s.creator_id, arr);
  }
  const reviewsByCreator = new Map<string, { rating: number }[]>();
  for (const r of reviews ?? []) {
    const arr = reviewsByCreator.get(r.reviewee_id) ?? [];
    arr.push({ rating: r.rating });
    reviewsByCreator.set(r.reviewee_id, arr);
  }

  return profiles.map((p) => {
    const base = baseById.get(p.profile_id);
    const accounts = socialsByCreator.get(p.profile_id) ?? [];
    const primary = accounts.slice().sort((a, b) => b.followers - a.followers)[0];
    const unlocked = unlockedSet.has(p.profile_id);
    const { avg: rating, count: ratingCount } = ratingSummary(reviewsByCreator.get(p.profile_id) ?? []);
    return {
      id: p.profile_id,
      full_name: base?.full_name ?? null,
      username: unlocked ? (base?.username ?? null) : null,
      location: p.location,
      categories: p.categories,
      languages: p.languages ?? [],
      price_from: p.price_from,
      verified: p.verified,
      avatar_url: p.avatar_url,
      primaryPlatform: primary?.platform ?? null,
      platforms: accounts.map((a) => a.platform),
      rating,
      ratingCount,
      availability: p.availability,
      followers: totalFollowers(accounts),
      engagement: weightedEngagement(accounts),
      unlocked,
    };
  });
}

/** A single unlocked creator's full media kit, for the brand's read-only
    "View Full Profile" screen — null if not found OR not yet unlocked (the
    caller should treat both the same: nothing to show). */
export async function getUnlockedCreatorMediaKit(
  brandId: string,
  creatorId: string,
): Promise<{ name: string; username: string | null; mediaKit: MediaKitData } | null> {
  const supabase = await createClient();
  const { data: unlock } = await supabase
    .from("creator_unlocks")
    .select("creator_id")
    .eq("brand_id", brandId)
    .eq("creator_id", creatorId)
    .maybeSingle();
  if (!unlock) return null;

  const admin = createAdminClient();
  const [{ data: base }, { data: creatorProfile }, { data: socialAccounts }, { data: portfolioItems }, { data: services }, reviews, onTimeRate] =
    await Promise.all([
      admin.from("profiles").select("full_name, username, membership_plan").eq("id", creatorId).maybeSingle(),
      supabase.from("creator_profiles").select("*").eq("profile_id", creatorId).maybeSingle<CreatorProfile>(),
      supabase.from("social_accounts").select("platform, handle, followers, engagement, last_synced_at").eq("creator_id", creatorId),
      supabase
        .from("portfolio_items")
        .select("brand_name, campaign_name, platform, result_text, cover_url")
        .eq("creator_id", creatorId)
        .order("created_at", { ascending: false }),
      supabase
        .from("creator_services")
        .select("id, name, price, deliverables, turnaround_days, category, platforms, equipment, gear_specs, addon_label, addon_price")
        .eq("creator_id", creatorId),
      getReviewsWithReviewers(creatorId),
      getOnTimePostingRate(creatorId),
    ]);
  if (!base) return null;

  return {
    name: base.full_name || base.username || "Creator",
    username: base.username,
    mediaKit: {
      name: base.full_name || base.username || "Creator",
      creatorProfile: creatorProfile ?? null,
      socialAccounts: socialAccounts ?? [],
      portfolioItems: portfolioItems ?? [],
      services: (services ?? []) as CreatorService[],
      reviews,
      onTimeRate,
      membershipPlan: base.membership_plan,
    },
  };
}
