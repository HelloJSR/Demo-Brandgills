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
import { hideIdentity, identityWords } from "@/lib/creator-privacy";
import { featuredFirst, getFeatured } from "@/lib/featured";

export type { DiscoveryCreator } from "@/lib/discovery-types";

export async function getDiscoverableCreators(brandId: string): Promise<DiscoveryCreator[]> {
  const supabase = await createClient();
  const COLS = "profile_id, location, categories, languages, price_from, verified, featured, avatar_url, availability";
  const list = (cols: string) =>
    supabase
      .from("creator_profiles")
      .select(cols)
      .eq("is_public", true)
      // Admin-featured creators (Admin → Ratings & Featured) lead the list.
      .order("featured", { ascending: false })
      .limit(300);
  // Nationality comes with migration 0089; before it is run the list loads without it.
  const first = await list(`${COLS}, nationality`);
  let listed = first.data;
  const listErr = first.error;
  if (listErr) ({ data: listed } = await list(COLS));
  const allProfiles = (listed ?? []) as unknown as { profile_id: string; location: string | null; categories: string[]; languages: string[] | null; price_from: number | null; verified: boolean; featured: boolean; avatar_url: string | null; availability: string; nationality?: string | null }[];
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
  const [{ data: baseProfiles }, { data: socials }, { data: unlocks }, { data: reviews }, featured] = await Promise.all([
    admin.from("profiles").select("id, full_name, username").in("id", ids),
    supabase.from("social_accounts").select("creator_id, platform, followers, engagement").in("creator_id", ids),
    supabase.from("creator_unlocks").select("creator_id").eq("brand_id", brandId),
    supabase.from("reviews").select("reviewee_id, rating").in("reviewee_id", ids),
    getFeatured(["creator"]),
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

  // Admin-featured creators lead the list, in the admin's order (position 1 first).
  return featuredFirst(profiles, (p) => featured.get(p.profile_id)).map((p) => {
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
      nationality: p.nationality ?? null,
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
      featured: featured.has(p.profile_id),
    };
  });
}

const COUNTS_AS_DEAL_EXCLUDED = ["invitation", "application", "negotiation", "declined", "cancelled"];
const COMPLETED_STAGES = ["completion", "rating"];

/** A creator's real track record, across every brand (RLS would only show this brand's own). */
async function getPastCollabs(creatorId: string): Promise<{ total: number; completed: number; inProgress: number }> {
  const { data } = await createAdminClient().from("collaborations").select("stage").eq("creator_id", creatorId);
  const deals = (data ?? []).filter((c) => !COUNTS_AS_DEAL_EXCLUDED.includes(c.stage));
  const completed = deals.filter((c) => COMPLETED_STAGES.includes(c.stage)).length;
  return { total: deals.length, completed, inProgress: deals.length - completed };
}

export interface BrandCreatorView {
  name: string;
  username: string | null;
  /** True until this brand unlocks the creator: name, username, handles and contact details are gone from `mediaKit`. */
  locked: boolean;
  mediaKit: MediaKitData;
}

/** A creator's profile for a brand. Every brand may read it; until unlocked, whatever would
    identify the creator is removed HERE on the server, so it never reaches the browser.
    Null when the creator doesn't exist or isn't visible to brands. */
export async function getCreatorProfileForBrand(brandId: string, creatorId: string): Promise<BrandCreatorView | null> {
  if (await isCreatorHiddenFromBrands(creatorId)) return null;
  const supabase = await createClient();
  const [{ data: unlock }, rule] = await Promise.all([
    supabase.from("creator_unlocks").select("creator_id").eq("brand_id", brandId).eq("creator_id", creatorId).maybeSingle(),
    getAccessRule("creator_profile", brandId),
  ]);
  const locked = rule.locked && !unlock;

  const admin = createAdminClient();
  const [{ data: base }, { data: creatorProfile }, { data: socialAccounts }, { data: portfolioItems }, { data: services }, reviews, onTimeRate, pastCollabs] =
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
        .select("id, name, price, description, deliverables, turnaround_days, category, platforms, equipment, gear_specs, addon_label, addon_price")
        .eq("creator_id", creatorId),
      getReviewsWithReviewers(creatorId, true),
      getOnTimePostingRate(creatorId, true),
      getPastCollabs(creatorId),
    ]);
  if (!base) return null;
  // A private creator can only be opened by a brand that already unlocked them.
  if (locked && !creatorProfile?.is_public) return null;

  const realName = base.full_name || base.username || "Creator";
  const accounts = socialAccounts ?? [];
  const about = creatorProfile?.about || creatorProfile?.bio || null;
  const fullKit: MediaKitData = {
    name: realName,
    creatorProfile: creatorProfile ?? null,
    socialAccounts: accounts,
    portfolioItems: portfolioItems ?? [],
    services: (services ?? []) as CreatorService[],
    reviews,
    onTimeRate,
    membershipPlan: base.membership_plan,
    about,
    pastCollabs,
  };
  if (!locked) return { name: realName, username: base.username, locked: false, mediaKit: fullKit };

  const words = identityWords(base.full_name, base.username, ...accounts.map((a) => a.handle));
  const clean = (text: string | null | undefined) => hideIdentity(text, words);
  const hidePhoto = (rule.hide ?? []).includes("photo");
  const maskedName = maskName(realName);
  return {
    name: maskedName,
    username: null,
    locked: true,
    mediaKit: {
      ...fullKit,
      name: maskedName,
      creatorProfile: creatorProfile
        ? {
            ...creatorProfile,
            bio: null,
            about: null,
            license_number: null,
            license_document_url: null,
            trust_line: clean(creatorProfile.trust_line),
            avatar_url: hidePhoto ? null : creatorProfile.avatar_url,
            cover_url: hidePhoto ? null : creatorProfile.cover_url,
            certifications: Array.isArray(creatorProfile.certifications)
              ? creatorProfile.certifications.map((c) => ({ ...c, url: null, title: clean(c.title) ?? "", issuer: clean(c.issuer) ?? "" }))
              : creatorProfile.certifications,
          }
        : null,
      socialAccounts: accounts.map((a) => ({ ...a, handle: null })),
      portfolioItems: (portfolioItems ?? []).map((p) => ({
        ...p,
        brand_name: clean(p.brand_name) ?? "",
        campaign_name: clean(p.campaign_name),
        result_text: clean(p.result_text),
        cover_url: hidePhoto ? null : p.cover_url,
      })),
      services: ((services ?? []) as CreatorService[]).map((v) => ({
        ...v,
        name: clean(v.name) ?? "",
        description: clean(v.description),
        deliverables: clean(v.deliverables),
        gear_specs: clean(v.gear_specs),
        addon_label: clean(v.addon_label),
      })),
      reviews: reviews.map((r) => ({ ...r, comment: clean(r.comment) })),
      membershipPlan: undefined,
      about: clean(about),
    },
  };
}

/** Who an offer goes to when the brand opened it from a creator's card: the brand may not know the username yet. */
export async function getOfferTarget(brandId: string, creatorId: string): Promise<{ id: string; name: string; username: string | null } | null> {
  const view = await getCreatorProfileForBrand(brandId, creatorId);
  return view ? { id: creatorId, name: view.name, username: view.username } : null;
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
