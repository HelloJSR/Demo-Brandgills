// Deterministic mock fit score — not a real model call. Swap this for a real
// eligibility/fit score once matching is wired up; keep the same 0-100
// return shape so callers don't need to change. Lives in a plain module (no
// "use client"/server-only markers) so both client and server components can
// call it directly.
export function mockMatchScore(campaignId: string, followers: number): number {
  const seed = campaignId.charCodeAt(0) + campaignId.charCodeAt(campaignId.length - 1) + followers;
  return 76 + (seed % 21); // 76-96%
}

// -----------------------------------------------------------------------
// Real "fit" tags for a creator's application to a campaign — derived from
// actual data (category, follower tier, platforms, ratings, collaboration
// history, budget), not a hash of the application id. A tag only appears
// when its underlying condition is actually true; an application with no
// standout signals simply gets fewer (or zero) tags rather than three
// padded-out filler ones.
// -----------------------------------------------------------------------
export interface ApplicationFitSignals {
  categoryMatch: boolean;
  followerTierMatch: boolean;
  /** Count of the campaign's requested platforms this creator is active on. */
  platformOverlap: number;
  avgRating: number | null;
  reviewCount: number;
  completedCollabs: number;
  /** Has already completed at least one collaboration with THIS brand. */
  returningCreator: boolean;
  /** null when there's no budget or no quote to compare. */
  withinBudget: boolean | null;
  weightedEngagementPct: number;
}

const HIGH_ENGAGEMENT_PCT = 4;
const HIGH_RATING = 4.5;
const MIN_REVIEWS_FOR_RATING_TAG = 3;
const EXPERIENCED_COLLAB_COUNT = 5;

export function computeApplicationTags(s: ApplicationFitSignals): string[] {
  const tags: string[] = [];
  if (s.returningCreator) tags.push("Worked With You Before");
  if (s.avgRating !== null && s.avgRating >= HIGH_RATING && s.reviewCount >= MIN_REVIEWS_FOR_RATING_TAG) tags.push("Highly Rated");
  if (s.categoryMatch) tags.push("Category Match");
  if (s.followerTierMatch) tags.push("Right Audience Size");
  if (s.completedCollabs >= EXPERIENCED_COLLAB_COUNT) tags.push("Experienced");
  else if (s.completedCollabs >= 1) tags.push("Proven Track Record");
  if (s.platformOverlap > 0) tags.push(s.platformOverlap > 1 ? "Multi-Platform Match" : "Platform Match");
  if (s.weightedEngagementPct >= HIGH_ENGAGEMENT_PCT) tags.push("Highly Engaged");
  if (s.withinBudget) tags.push("Within Budget");
  return tags.slice(0, 3);
}
