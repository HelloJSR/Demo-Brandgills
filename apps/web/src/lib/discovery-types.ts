// Client-safe types + pure helpers for Creator Discovery — kept separate
// from discovery-data.ts because that file imports the server-only Supabase
// client (next/headers), which breaks the bundle for any client component
// that imports anything from the same module.

export interface DiscoveryCreator {
  id: string;
  full_name: string | null;
  /** null unless this brand has already spent credits to unlock this creator — never sent to the client otherwise. */
  username: string | null;
  /** Access Control: full_name is masked ("N******") until unlocked. */
  name_locked?: boolean;
  location: string | null;
  categories: string[];
  languages: string[];
  /** ISO country code (creator profile → Nationality). */
  nationality?: string | null;
  price_from: number | null;
  verified: boolean;
  avatar_url: string | null;
  primaryPlatform: string | null;
  platforms: string[];
  followers: number;
  engagement: number;
  rating: number;
  ratingCount: number;
  availability: string;
  unlocked: boolean;
  /** Picked by the admin (Admin → Featured): listed first, with a Featured badge. */
  featured?: boolean;
}

// ---------------------------------------------------------------------------
// RECOMMENDATIONS — scored against the brand's own campaigns
// ---------------------------------------------------------------------------
// BrandPrefs is built server-side from the brand's campaign briefs
// (categories, platforms, locations, languages, payout per creator, follower
// range). Each creator gets a 0–99 fit score; without any campaigns the
// score falls back to creator quality (engagement, rating, verification).
export type MatchTier = "top" | "rising" | "potential";
export const MATCH_TIER_LABEL: Record<MatchTier, string> = {
  top: "Top Match",
  rising: "Rising",
  potential: "High Potential",
};

export interface BrandPrefs {
  campaignCount: number;
  categories: string[];
  platforms: string[];
  locations: string[];
  languages: string[];
  /** Average payout per creator slot, INR. */
  payoutPerCreator: number | null;
  minFollowers: number | null;
  maxFollowers: number | null;
}

export interface RecommendedCreator extends DiscoveryCreator {
  matchScore: number;
  tier: MatchTier;
  /** Short "why": the strongest fit signals. */
  reason: string;
}

const lc = (v: string) => v.trim().toLowerCase();

export function scoreCreatorFit(c: DiscoveryCreator, p: BrandPrefs | null): { score: number; reasons: string[] } {
  const reasons: string[] = [];
  const quality = Math.min(c.engagement / 6, 1) * 0.5 + (c.ratingCount > 0 ? (c.rating / 5) * 0.3 : 0.15) + (c.verified ? 0.2 : 0);
  if (!p || p.campaignCount === 0) {
    if (c.engagement >= 4) reasons.push("high engagement");
    if (c.verified) reasons.push("verified");
    if (c.ratingCount > 0 && c.rating >= 4.5) reasons.push("top rated");
    return { score: Math.round(40 + quality * 55), reasons };
  }
  let pts = 0;
  const cats = new Set(p.categories.map(lc));
  if (c.categories.some((x) => cats.has(lc(x)))) {
    pts += 30;
    reasons.push("niche match");
  }
  const plats = new Set(p.platforms.map(lc));
  const platHits = c.platforms.filter((x) => plats.has(lc(x))).length;
  if (platHits) {
    pts += Math.min(20, 12 + platHits * 4);
    reasons.push("same platforms");
  }
  if (c.location && p.locations.some((l) => lc(l).includes(lc(c.location!).split(",")[0]) || lc(c.location!).includes(lc(l).split(",")[0]))) {
    pts += 12;
    reasons.push("local");
  }
  if (p.languages.length && c.languages.some((x) => p.languages.map(lc).includes(lc(x)))) pts += 5;
  if (p.payoutPerCreator && c.price_from) {
    if (c.price_from <= p.payoutPerCreator) {
      pts += 13;
      reasons.push("within budget");
    } else pts += Math.max(0, 13 * (1 - (c.price_from - p.payoutPerCreator) / p.payoutPerCreator));
  } else pts += 6;
  const inRange = (p.minFollowers == null || c.followers >= p.minFollowers) && (p.maxFollowers == null || c.followers <= p.maxFollowers);
  if (inRange) pts += 5;
  pts += quality * 15;
  if (c.engagement >= 4 && reasons.length < 3) reasons.push("high engagement");
  return { score: Math.max(1, Math.min(99, Math.round(pts))), reasons };
}

/** Ranked recommendations; `page` pages through the ranking (the Refresh button). */
export function getRecommendations(creators: DiscoveryCreator[], prefs: BrandPrefs | null, count = 4, page = 0): RecommendedCreator[] {
  const ranked = creators
    .map((c) => {
      const { score, reasons } = scoreCreatorFit(c, prefs);
      const tier: MatchTier = score >= 80 ? "top" : score >= 60 ? "rising" : "potential";
      return { ...c, matchScore: score, tier, reason: reasons.slice(0, 2).join(" · ") || "good overall fit" };
    })
    .sort((a, b) => b.matchScore - a.matchScore)
    .slice(0, Math.max(count * 3, count));
  if (ranked.length <= count) return ranked;
  const pages = Math.ceil(ranked.length / count);
  const start = (page % pages) * count;
  return ranked.slice(start, start + count);
}
