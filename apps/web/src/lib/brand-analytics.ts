import { createClient } from "@/lib/supabase/server";
import { getPublicProfilesByIds } from "@/lib/collaboration-data";
import { followerTierBands, followerTierFor, followerTierLabels, type FollowerTier } from "@/lib/follower-tiers";
import { getFollowerTiers } from "@/lib/follower-tiers-server";
import type { DateBounds } from "@/lib/date-range";

// Brand → Reports: every collaboration the brand agreed, with what it cost and what the
// creator's connected accounts say it can reach. Reach and engagement are estimates from
// the creator's followers and engagement rate, not post insights.

export interface ReportFilters {
  campaign?: string;
  type?: string;
  platform?: string;
  niche?: string;
  location?: string;
  tier?: string;
  creator?: string;
}

export interface ReportDeal {
  id: string;
  date: string;
  campaignId: string | null;
  campaignTitle: string;
  type: "Paid" | "Barter";
  niche: string;
  location: string;
  platform: string;
  tier: string;
  creatorId: string;
  creatorName: string;
  stage: string;
  /** INR committed to this deal (0 for a barter). */
  cost: number;
  completed: boolean;
  estReach: number;
  estEngagements: number;
}

export interface BrandAnalytics {
  deals: ReportDeal[];
  options: { campaigns: { id: string; title: string }[]; platforms: string[]; niches: string[]; locations: string[]; tiers: string[]; creators: { id: string; name: string }[] };
  applications: number;
  creatorsViewed: { date: string }[];
}

/** Deals that went past the offer: an agreed collaboration. */
const AGREED = new Set(["agreement", "scheduling", "escrow_funded", "content_creation", "content_submission", "review", "revision", "approval", "payment", "completion", "rating"]);
const DONE = new Set(["completion", "rating"]);

/** The influencer tier label (Admin → Influencer Tiers) for a follower count. */
export function tierOf(followers: number, tiers: FollowerTier[]): string {
  const t = followerTierFor(followers, tiers);
  return followerTierLabels(tiers)[t] ?? t;
}

const cityOf = (location: string | null | undefined) => (location ?? "").split(",")[0].trim() || "Not set";

export async function getBrandAnalytics(brandId: string, bounds: DateBounds, f: ReportFilters): Promise<BrandAnalytics> {
  const supabase = await createClient();
  const tiers = await getFollowerTiers();
  const [{ data: campaigns }, { data: collabs }, { data: views }] = await Promise.all([
    supabase.from("campaigns").select("id, title, campaign_type, category, location").eq("brand_id", brandId).limit(1000),
    supabase.from("collaborations").select("id, campaign_id, creator_id, stage, amount, platform, created_at").eq("brand_id", brandId).limit(5000),
    supabase.from("brand_creator_lists").select("updated_at").eq("brand_id", brandId).eq("list", "viewed").limit(5000),
  ]);
  const campaignRows = (campaigns ?? []) as { id: string; title: string; campaign_type: string; category: string | null; location: string | null }[];
  const campaignOf = new Map(campaignRows.map((c) => [c.id, c]));
  const agreed = ((collabs ?? []) as { id: string; campaign_id: string | null; creator_id: string; stage: string; amount: number | null; platform: string | null; created_at: string }[]).filter((c) =>
    AGREED.has(c.stage),
  );
  const creatorIds = Array.from(new Set(agreed.map((c) => c.creator_id)));
  const [people, { data: socials }, { data: profiles }, { count: applications }] = await Promise.all([
    getPublicProfilesByIds(creatorIds),
    creatorIds.length ? supabase.from("social_accounts").select("creator_id, platform, followers, engagement").in("creator_id", creatorIds) : Promise.resolve({ data: [] }),
    creatorIds.length ? supabase.from("creator_profiles").select("profile_id, location, categories").in("profile_id", creatorIds) : Promise.resolve({ data: [] }),
    campaignRows.length ? supabase.from("campaign_applications").select("id", { count: "exact", head: true }).in("campaign_id", campaignRows.map((c) => c.id)) : Promise.resolve({ count: 0 }),
  ]);
  const accountsOf = new Map<string, { platform: string; followers: number; engagement: number }[]>();
  for (const s of (socials ?? []) as { creator_id: string; platform: string; followers: number; engagement: number }[]) {
    const list = accountsOf.get(s.creator_id) ?? [];
    list.push({ platform: s.platform, followers: Number(s.followers ?? 0), engagement: Number(s.engagement ?? 0) });
    accountsOf.set(s.creator_id, list);
  }
  const profileOf = new Map(((profiles ?? []) as { profile_id: string; location: string | null; categories: string[] | null }[]).map((p) => [p.profile_id, p]));

  const all: ReportDeal[] = agreed.map((c) => {
    const campaign = c.campaign_id ? campaignOf.get(c.campaign_id) : undefined;
    const creator = profileOf.get(c.creator_id);
    const platform = (c.platform ?? "").split(",")[0].trim() || "Not set";
    const accounts = accountsOf.get(c.creator_id) ?? [];
    const onPlatform = accounts.filter((a) => a.platform.toLowerCase() === platform.toLowerCase());
    const used = onPlatform.length ? onPlatform : accounts;
    const followers = used.reduce((s, a) => s + a.followers, 0);
    const engagements = used.reduce((s, a) => s + (a.followers * a.engagement) / 100, 0);
    const person = people.get(c.creator_id);
    const barter = campaign?.campaign_type === "barter" || !(Number(c.amount) > 0);
    return {
      id: c.id,
      date: c.created_at,
      campaignId: c.campaign_id,
      campaignTitle: campaign?.title ?? "Direct collaborations",
      type: barter ? "Barter" : "Paid",
      niche: campaign?.category || creator?.categories?.[0] || "Not set",
      location: cityOf(campaign?.location || creator?.location),
      platform,
      tier: tierOf(accounts.reduce((s, a) => s + a.followers, 0), tiers),
      creatorId: c.creator_id,
      creatorName: person?.full_name || person?.username || "Creator",
      stage: c.stage,
      cost: barter ? 0 : Number(c.amount ?? 0),
      completed: DONE.has(c.stage),
      estReach: followers,
      estEngagements: Math.round(engagements),
    };
  });

  const inRange = (iso: string) => (!bounds.fromIso || iso >= bounds.fromIso) && (!bounds.toIso || iso < bounds.toIso);
  const deals = all.filter(
    (d) =>
      inRange(d.date) &&
      (!f.campaign || (f.campaign === "direct" ? !d.campaignId : d.campaignId === f.campaign)) &&
      (!f.type || d.type === f.type) &&
      (!f.platform || d.platform === f.platform) &&
      (!f.niche || d.niche === f.niche) &&
      (!f.location || d.location === f.location) &&
      (!f.tier || d.tier === f.tier) &&
      (!f.creator || d.creatorId === f.creator),
  );
  const uniq = (xs: string[]) => Array.from(new Set(xs)).sort((a, b) => a.localeCompare(b));
  return {
    deals,
    options: {
      campaigns: [...campaignRows.map((c) => ({ id: c.id, title: c.title })), ...(all.some((d) => !d.campaignId) ? [{ id: "direct", title: "Direct collaborations" }] : [])],
      platforms: uniq(all.map((d) => d.platform)),
      niches: uniq(all.map((d) => d.niche)),
      locations: uniq(all.map((d) => d.location)),
      tiers: followerTierBands(tiers).map((t) => t.label).filter((l) => all.some((d) => d.tier === l)),
      creators: Array.from(new Map(all.map((d) => [d.creatorId, d.creatorName])).entries()).map(([id, name]) => ({ id, name })),
    },
    applications: applications ?? 0,
    creatorsViewed: ((views ?? []) as { updated_at: string }[]).filter((v) => inRange(v.updated_at)).map((v) => ({ date: v.updated_at })),
  };
}
