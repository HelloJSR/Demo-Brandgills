// Creator portfolio — shared by the Portfolio page (client) and its server
// data / actions. A portfolio item's `platform` column holds one or more
// platforms as "Instagram, YouTube" so every existing reader still shows text.

export const PORTFOLIO_PLATFORMS = ["Instagram", "YouTube", "TikTok", "Facebook", "LinkedIn", "X", "Snapchat", "Pinterest"];

/** "Instagram, YouTube" → ["Instagram", "YouTube"] */
export function platformsOf(value: string | null | undefined): string[] {
  return [...new Set((value ?? "").split(",").map((p) => p.trim()).filter(Boolean))];
}

/** ["Instagram", "YouTube"] → "Instagram, YouTube" (null when empty). */
export function joinPlatforms(list: string[]): string | null {
  const clean = [...new Set(list.map((p) => p.trim()).filter(Boolean))].slice(0, 12);
  return clean.length ? clean.join(", ") : null;
}

export interface PortfolioItem {
  id: string;
  brand_name: string;
  campaign_name: string | null;
  platform: string | null;
  result_text: string | null;
  cover_url: string | null;
  /** Set when imported from a completed BrandGills collaboration ("Verified on BrandGills"). */
  collaboration_id?: string | null;
}

/** A completed BrandGills collaboration the creator can add to their portfolio. */
export interface PortfolioCollab {
  id: string;
  brand: string;
  campaign: string | null;
  platforms: string[];
  /** What was delivered, e.g. "2 Reels, 3 Stories". */
  delivered: string;
  completedAt: string;
  rating: number | null;
  inPortfolio: boolean;
}
