import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { totalFollowers, weightedEngagement, ratingSummary, type SocialAccountStat } from "@/lib/creator-stats";
import { getReviewsWithReviewers, getOnTimePostingRate } from "@/lib/media-kit-data";
import type { MediaKitData } from "@/components/creator/MediaKitContent";
import type { CreatorProfile, CreatorService } from "@brandgills/shared";
import type { BrandPrefs, DiscoveryCreator } from "@/lib/discovery-types";

import { getPlatformSettings } from "@/lib/platform-settings";
import { getAccessRule, maskName } from "@/lib/access";
import { creatorsHiddenFromBrands, isCreatorHiddenFromBrands } from "@/lib/creator-visibility";

export type { DiscoveryCreator } from "@/lib/discovery-types";

export async function getDiscoverableCreators(brandId: string): Promise<DiscoveryCreator[]> {
  const supabase = await createClient();
  const { data: allProfiles } = await supabase
    .from("creator_profiles")
    .select("profile_id, location, categories, languages, price_from, verified, featured, avatar_url, availability")
    .eq("is_public", true)
    // Admin-featured creators (Admin → Ratings & Featured) lead the list.
    .order("featured", { ascending: false })
    .limit(300);
  if (!allProfiles || allProfiles.length === 0) return [];
  // Creators still waiting for BrandGills to verify their documents aren't shown to brands.
  const hidden = await creatorsHiddenFromBrands(allProfiles.map((p) => p.profile_id));
  const profiles = hidden.size ? allProfiles.filter((p) => !hidden.has(p.profile_id)) : allProfiles;
  if (profiles.length === 0) return [];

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
  // Access Control → "Creator identity & full profile": when the rule is
  // open every creator counts as unlocked; when locked, the admin-chosen
  // details (name / photo) are withheld here, before reaching the browser.
  const rule = await getAccessRule("creator_profile", brandId);
  const hideName = rule.locked && (rule.hide ?? []).includes("name");
  const hidePhoto = rule.locked && (rule.hide ?? []).includes("photo");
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
    const unlocked = !rule.locked || unlockedSet.has(p.profile_id);
    const { avg: rating, count: ratingCount } = ratingSummary(reviewsByCreator.get(p.profile_id) ?? []);
    return {
      id: p.profile_id,
      full_name: !unlocked && hideName ? maskName(base?.full_name) : (base?.full_name ?? null),
      name_locked: !unlocked && hideName,
      username: unlocked ? (base?.username ?? null) : null,
      location: p.location,
      categories: p.categories,
      languages: p.languages ?? [],
      price_from: p.price_from,
      verified: p.verified,
      avatar_url: !unlocked && hidePhoto ? null : p.avatar_url,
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
  if (await isCreatorHiddenFromBrands(creatorId)) return null;
  const supabase = await createClient();
  const { data: unlock } = await supabase
    .from("creator_unlocks")
    .select("creator_id")
    .eq("brand_id", brandId)
    .eq("creator_id", creatorId)
    .maybeSingle();
  // With the Access Control rule open, every creator's full profile is visible.
  if (!unlock && (await getAccessRule("creator_profile", brandId)).locked) return null;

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

/** What this brand usually looks for, from its campaign briefs — feeds recommendations. */
export async function getBrandPrefs(brandId: string): Promise<BrandPrefs> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("campaigns")
    .select("category, platforms, location, eligibility, budget, creator_slots")
    .eq("brand_id", brandId)
    .order("created_at", { ascending: false })
    .limit(30);
  const rows = data ?? [];
  const uniq = (xs: (string | null | undefined)[]) => [...new Set(xs.filter((x): x is string => !!x && !!x.trim()))];
  const payouts = rows.filter((r) => r.budget && r.creator_slots).map((r) => Number(r.budget) / Math.max(1, Number(r.creator_slots)));
  const elig = rows.map((r) => (r.eligibility ?? {}) as { languages?: string[]; min_followers?: number; max_followers?: number; audience_locations?: string[] });
  const mins = elig.map((e) => e.min_followers).filter((n): n is number => typeof n === "number");
  const maxs = elig.map((e) => e.max_followers).filter((n): n is number => typeof n === "number");
  return {
    campaignCount: rows.length,
    categories: uniq(rows.map((r) => r.category)),
    platforms: uniq(rows.flatMap((r) => (r.platforms as string[] | null) ?? [])),
    locations: uniq([...rows.map((r) => r.location), ...elig.flatMap((e) => e.audience_locations ?? [])]),
    languages: uniq(elig.flatMap((e) => e.languages ?? [])),
    payoutPerCreator: payouts.length ? payouts.reduce((a, b) => a + b, 0) / payouts.length : null,
    minFollowers: mins.length ? Math.min(...mins) : null,
    maxFollowers: maxs.length ? Math.max(...maxs) : null,
  };
}
