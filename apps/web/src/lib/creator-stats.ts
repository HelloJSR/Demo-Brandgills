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

/** Buckets a follower count into the same ranges FOLLOWER_TIERS
 *  (packages/shared) labels — used wherever a follower-tier filter needs
 *  to be applied against real numbers rather than just displaying the
 *  static label list. */
export function tierForFollowers(count: number): "starter" | "nano" | "micro" | "mid" | "macro" | "mega" {
  if (count >= 1_000_000) return "mega";
  if (count >= 250_000) return "macro";
  if (count >= 50_000) return "mid";
  if (count >= 10_000) return "micro";
  if (count >= 1_000) return "nano";
  return "starter";
}

// Same numeric boundaries as tierForFollowers above, keyed by tier value —
// lets a campaign's follower_tier be checked against a real follower count
// instead of just displayed as a label.
const FOLLOWER_TIER_RANGES: Record<string, { min: number; max: number | null }> = {
  starter: { min: 0, max: 999 },
  nano: { min: 1_000, max: 10_000 },
  micro: { min: 10_000, max: 50_000 },
  mid: { min: 50_000, max: 250_000 },
  macro: { min: 250_000, max: 1_000_000 },
  mega: { min: 1_000_000, max: null },
};

/** Whether a creator with this many followers qualifies for a campaign's
 *  follower requirement — explicit eligibility min/max (set per-side) takes
 *  priority over the follower_tier preset, matching the "overrides the tier
 *  above" hint shown on the campaign form. No tier and no explicit range
 *  means the campaign is open to any follower count. */
export function meetsFollowerRequirement(
  followers: number,
  followerTier: string | null | undefined,
  eligibility?: { min_followers?: number | null; max_followers?: number | null } | null,
): boolean {
  const tierRange = followerTier ? FOLLOWER_TIER_RANGES[followerTier] : undefined;
  const min = eligibility?.min_followers ?? tierRange?.min ?? null;
  const max = eligibility?.max_followers ?? tierRange?.max ?? null;
  if (min != null && followers < min) return false;
  if (max != null && followers > max) return false;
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
