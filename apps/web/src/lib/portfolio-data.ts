import "server-only";
import { createClient } from "@/lib/supabase/server";
import { getPublicProfilesByIds } from "@/lib/collaboration-data";
import { platformsOf, type PortfolioCollab, type PortfolioItem } from "@/lib/portfolio";

// Creator → Portfolio: the creator's items, and their completed BrandGills
// collaborations that can be added ("From BrandGills").

/** Stages that count as finished work. */
export const COMPLETED_STAGES = ["completion", "rating"];

const BASE_COLS = "id, brand_name, campaign_name, platform, result_text, cover_url";

/** The creator's portfolio items. Works before migration 0062 too (no collaboration_id column yet). */
export async function getPortfolioItems(creatorId: string): Promise<PortfolioItem[]> {
  const supabase = await createClient();
  const withLink = await supabase.from("portfolio_items").select(`${BASE_COLS}, collaboration_id`).eq("creator_id", creatorId).order("created_at", { ascending: false });
  if (!withLink.error) return (withLink.data ?? []) as PortfolioItem[];
  const plain = await supabase.from("portfolio_items").select(BASE_COLS).eq("creator_id", creatorId).order("created_at", { ascending: false });
  return (plain.data ?? []) as PortfolioItem[];
}

/** "2 Reels, 1 Story" from a collaboration's deliverable types. */
function deliveredSummary(types: string[]): string {
  const counts = new Map<string, number>();
  for (const t of types) {
    const k = t.trim();
    if (k) counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  return [...counts]
    .map(([type, n]) => `${n} ${n > 1 && !/\s/.test(type) && !/s$/i.test(type) ? `${type}s` : type}`)
    .join(", ");
}

/** Completed collaborations, newest first, each marked if it's already in the portfolio. */
export async function getPortfolioCollabs(creatorId: string): Promise<PortfolioCollab[]> {
  const supabase = await createClient();
  const { data: collabs } = await supabase
    .from("collaborations")
    .select("id, brand_id, campaign_id, platform, updated_at")
    .eq("creator_id", creatorId)
    .in("stage", COMPLETED_STAGES)
    .order("updated_at", { ascending: false })
    .limit(200);
  const rows = (collabs ?? []) as { id: string; brand_id: string; campaign_id: string | null; platform: string | null; updated_at: string }[];
  if (!rows.length) return [];

  const ids = rows.map((c) => c.id);
  const campaignIds = [...new Set(rows.map((c) => c.campaign_id).filter((x): x is string => !!x))];
  const [brands, { data: campaigns }, { data: deliverables }, { data: reviews }, linked] = await Promise.all([
    getPublicProfilesByIds([...new Set(rows.map((c) => c.brand_id))]),
    campaignIds.length ? supabase.from("campaigns").select("id, title, platforms").in("id", campaignIds) : Promise.resolve({ data: [] }),
    supabase.from("deliverables").select("collaboration_id, type").in("collaboration_id", ids),
    supabase.from("reviews").select("collaboration_id, rating").eq("reviewee_id", creatorId).in("collaboration_id", ids),
    // Before migration 0062 this column doesn't exist — then nothing is "already added".
    supabase.from("portfolio_items").select("collaboration_id").eq("creator_id", creatorId).in("collaboration_id", ids),
  ]);

  const campaignById = new Map(((campaigns ?? []) as { id: string; title: string; platforms: string[] | null }[]).map((c) => [c.id, c]));
  const dl = (deliverables ?? []) as { collaboration_id: string; type: string }[];
  const ratingBy = new Map(((reviews ?? []) as { collaboration_id: string; rating: number }[]).map((r) => [r.collaboration_id, Number(r.rating)]));
  const added = new Set(linked.error ? [] : ((linked.data ?? []) as { collaboration_id: string | null }[]).map((p) => p.collaboration_id));

  return rows.map((c) => {
    const b = brands.get(c.brand_id);
    const camp = c.campaign_id ? campaignById.get(c.campaign_id) : undefined;
    return {
      id: c.id,
      brand: b?.business_name || b?.full_name || "Brand",
      campaign: camp?.title ?? null,
      platforms: [...new Set([...platformsOf(c.platform), ...(camp?.platforms ?? [])])],
      delivered: deliveredSummary(dl.filter((d) => d.collaboration_id === c.id).map((d) => d.type)),
      completedAt: c.updated_at,
      rating: ratingBy.get(c.id) ?? null,
      inPortfolio: added.has(c.id),
    };
  });
}
