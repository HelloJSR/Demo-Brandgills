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
}

// ---------------------------------------------------------------------------
// AI RECOMMENDATIONS — currently a deterministic mock, not a real model call.
// ---------------------------------------------------------------------------
// This is the one function to replace once AI matching is wired up: swap the
// body for a real recommendation call (e.g. score against the brand's past
// campaigns/categories/budget) and keep the same return shape so
// CreatorDiscoveryGrid doesn't need to change. Everything else on this page
// — filters, unlock, search — is real data, not mocked.
export type MatchTier = "top" | "rising" | "potential";
export const MATCH_TIER_LABEL: Record<MatchTier, string> = {
  top: "Top Match",
  rising: "Rising",
  potential: "High Potential",
};

export interface RecommendedCreator extends DiscoveryCreator {
  matchScore: number;
  tier: MatchTier;
}

export function getMockRecommendations(creators: DiscoveryCreator[], count = 3, refreshSeed = 0): RecommendedCreator[] {
  return creators
    .map((c) => {
      // Deterministic pseudo-score so it's stable across renders, not random —
      // a real model would score fit against the brand's budget/history here.
      // refreshSeed only exists so the mock "Refresh" button visibly does
      // something; a real integration wouldn't need it.
      const seed = c.id.charCodeAt(0) + c.id.charCodeAt(c.id.length - 1) + c.followers + refreshSeed * 7;
      const matchScore = 88 + (seed % 9); // 88-96%
      const tier: MatchTier = matchScore >= 95 ? "top" : matchScore >= 91 ? "rising" : "potential";
      return { ...c, matchScore, tier };
    })
    .sort((a, b) => b.matchScore - a.matchScore)
    .slice(0, count);
}
