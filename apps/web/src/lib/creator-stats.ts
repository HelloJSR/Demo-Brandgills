import { DEFAULT_FOLLOWER_TIER_LIST, followerTierFor, followerTierRange, type FollowerTier } from "@/lib/follower-tiers";

export interface SocialAccountStat {
  platform: string;
  handle: string | null;
  followers: number;
  engagement: number;
}

export interface ReviewStat {
  rating: number;
}

export const PLATFORM_COLORS: Record<string, string> = {
  Instagram: "#E1306C",
  YouTube: "#FF0000",
  Facebook: "#1877F2",
  LinkedIn: "#0A66C2",
  TikTok: "#000000",
  X: "#000000",
  Pinterest: "#E60023",
  Snapchat: "#FFFC00",
  Website: "#C9A227",
};

export function totalFollowers(accounts: SocialAccountStat[]): number {
  return accounts.reduce((s, a) => s + a.followers, 0);
}

/** Which influencer tier (Admin → Influencer Tiers) a follower count falls in.
 *  Pass the admin's tiers (getFollowerTiers); the built-in ones are the fallback. */
export function tierForFollowers(count: number, tiers: FollowerTier[] = DEFAULT_FOLLOWER_TIER_LIST): string {
  return followerTierFor(count, tiers);
}

/** Whether a creator with this many followers qualifies for a campaign's
 *  follower requirement — explicit eligibility min/max (set per-side) takes
 *  priority over the follower_tier preset, matching the "overrides the tier
 *  above" hint shown on the campaign form. No tier and no explicit range
 *  means the campaign is open to any follower count. The tier's band comes
 *  from the admin's tiers: from its start up to where the next tier starts. */
export function meetsFollowerRequirement(
  followers: number,
  followerTier: string | null | undefined,
  eligibility?: { min_followers?: number | null; max_followers?: number | null } | null,
  tiers: FollowerTier[] = DEFAULT_FOLLOWER_TIER_LIST,
): boolean {
  const tierRange = followerTierRange(tiers, followerTier);
  const min = eligibility?.min_followers ?? tierRange?.min ?? null;
  const explicitMax = eligibility?.max_followers ?? null;
  if (min != null && followers < min) return false;
  if (explicitMax != null) return followers <= explicitMax;
  // The tier runs up to the next tier's start (that count belongs to the next tier).
  if (tierRange?.max != null && followers >= tierRange.max) return false;
  return true;
}

export function weightedEngagement(accounts: SocialAccountStat[]): number {
  const total = totalFollowers(accounts);
  if (total === 0) return 0;
  const weighted = accounts.reduce((s, a) => s + a.followers * a.engagement, 0);
  return Math.round((weighted / total) * 100) / 100;
}

export function ratingSummary(reviews: ReviewStat[]): { avg: number; count: number } {
  const count = reviews.length;
  if (count === 0) return { avg: 0, count: 0 };
  const avg = reviews.reduce((s, r) => s + Number(r.rating), 0) / count;
  return { avg: Math.round(avg * 10) / 10, count };
}
