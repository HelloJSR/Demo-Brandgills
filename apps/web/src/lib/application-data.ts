import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import type { CampaignBrief } from "@/lib/campaign-data";
import type { ApplicationStatus } from "@brandgills/shared";
import { tierForFollowers, weightedEngagement } from "@/lib/creator-stats";
import { getFollowerTiers } from "@/lib/follower-tiers-server";
import { computeApplicationTags, type ApplicationFitSignals } from "@/lib/campaign-match";
import { getPlatformSettings } from "@/lib/platform-settings";
import { getAccessRule, maskName } from "@/lib/access";

/** Open campaign briefs a creator can browse and apply to. */
export async function getOpenCampaigns(): Promise<CampaignBrief[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("campaigns")
    .select(
      "id, brand_id, title, description, campaign_type, status, budget, category, creator_slots, platforms, location, follower_tier, execution_mode, deliverables, content_requirements, cover_url, start_date, application_deadline, created_at",
    )
    .eq("visibility", "public")
    .in("status", ["published", "applications_open"])
    .order("created_at", { ascending: false });
  return (data as CampaignBrief[] | null) ?? [];
}

export async function getCampaignById(id: string): Promise<CampaignBrief | null> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("campaigns")
    .select(
      "id, brand_id, title, description, campaign_type, status, budget, category, creator_slots, platforms, location, follower_tier, execution_mode, deliverables, content_requirements, cover_url, start_date, application_deadline, created_at",
    )
    .eq("id", id)
    .maybeSingle();
  return (data as CampaignBrief | null) ?? null;
}

export interface CampaignApplication {
  id: string;
  campaign_id: string;
  creator_id: string;
  status: ApplicationStatus;
  quote: number | null;
  notes: string | null;
  applied_at: string;
}

export async function getMyApplications(creatorId: string): Promise<CampaignApplication[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("campaign_applications")
    .select("id, campaign_id, creator_id, status, quote, notes, applied_at")
    .eq("creator_id", creatorId);
  return (data as CampaignApplication[] | null) ?? [];
}

export interface BrandApplicationRow extends CampaignApplication {
  campaign: { id: string; title: string; budget: number | null; creator_slots: number };
  /** Set once the application is approved and a collaboration (+ chat thread) exists for it. */
  collaboration_id: string | null;
}

/** Sidebar nav badge — applications still waiting on this brand's review. */
export async function getPendingApplicationsCount(brandId: string): Promise<number> {
  const supabase = await createClient();
  const { data: campaigns } = await supabase.from("campaigns").select("id").eq("brand_id", brandId);
  const campaignIds = (campaigns ?? []).map((c) => c.id);
  if (!campaignIds.length) return 0;
  const { count } = await supabase
    .from("campaign_applications")
    .select("id", { count: "exact", head: true })
    .in("campaign_id", campaignIds)
    .in("status", ["applied", "under_review"]);
  return count ?? 0;
}

/** Every application submitted to any of this brand's campaign briefs. */
export async function getBrandApplications(brandId: string): Promise<BrandApplicationRow[]> {
  const supabase = await createClient();
  const { data: campaigns } = await supabase.from("campaigns").select("id, title, budget, creator_slots").eq("brand_id", brandId).limit(300);
  if (!campaigns || campaigns.length === 0) return [];

  const campaignById = new Map(campaigns.map((c) => [c.id, c]));
  const campaignIds = campaigns.map((c) => c.id);
  const [{ data: applications }, { data: collaborations }] = await Promise.all([
    supabase
      .from("campaign_applications")
      .select("id, campaign_id, creator_id, status, quote, notes, applied_at")
      .in("campaign_id", campaignIds)
      .order("applied_at", { ascending: false })
      .limit(300),
    supabase.from("collaborations").select("id, campaign_id, creator_id").eq("brand_id", brandId).in("campaign_id", campaignIds),
  ]);

  // Approving an application always creates its collaboration with the same
  // (campaign_id, creator_id) pair — that combination is unique per brief,
  // so it's a reliable join key back to the chat thread it started.
  const collabByKey = new Map((collaborations ?? []).map((c) => [`${c.campaign_id}:${c.creator_id}`, c.id]));

  return (applications ?? []).map((a) => ({
    ...a,
    campaign: campaignById.get(a.campaign_id)!,
    collaboration_id: collabByKey.get(`${a.campaign_id}:${a.creator_id}`) ?? null,
  })) as BrandApplicationRow[];
}

export interface ApplicantProfile {
  fullName: string | null;
  username: string | null;
  avatarUrl: string | null;
  verified: boolean;
  unlocked: boolean;
  /** Access Control: fullName is masked ("N******") until unlocked. */
  nameLocked: boolean;
}

/** Avatar/verification for the applicant list — full_name/username needs the
    admin client (brand has no RLS relationship to a creator's profiles row
    yet just from an application), but creator_profiles is readable directly
    since applicants are public profiles. */
export async function getApplicantProfiles(brandId: string, creatorIds: string[]): Promise<Map<string, ApplicantProfile>> {
  if (creatorIds.length === 0) return new Map();
  const supabase = await createClient();
  const admin = createAdminClient();

  const [{ data: baseProfiles }, { data: creatorProfiles }, { data: unlocks }] = await Promise.all([
    admin.from("profiles").select("id, full_name, username").in("id", creatorIds),
    supabase.from("creator_profiles").select("profile_id, avatar_url, verified").in("profile_id", creatorIds),
    supabase.from("creator_unlocks").select("creator_id").eq("brand_id", brandId).in("creator_id", creatorIds),
  ]);

  const baseById = new Map((baseProfiles ?? []).map((p) => [p.id, p]));
  const creatorProfileById = new Map((creatorProfiles ?? []).map((c) => [c.profile_id, c]));
  const unlockedSet = new Set((unlocks ?? []).map((u) => u.creator_id));
  // Access Control: applicants' identity follows the same lock as Discovery.
  const rule = await getAccessRule("creator_profile", brandId);
  const hide = rule.locked ? (rule.hide ?? []) : [];

  const result = new Map<string, ApplicantProfile>();
  for (const id of creatorIds) {
    const base = baseById.get(id);
    const cp = creatorProfileById.get(id);
    const unlocked = !rule.locked || unlockedSet.has(id);
    result.set(id, {
      fullName: !unlocked && hide.includes("name") ? maskName(base?.full_name || base?.username) : (base?.full_name ?? null),
      nameLocked: !unlocked && hide.includes("name"),
      username: unlocked ? (base?.username ?? null) : null,
      avatarUrl: !unlocked && hide.includes("photo") ? null : (cp?.avatar_url ?? null),
      verified: cp?.verified ?? false,
      unlocked,
    });
  }
  return result;
}

/** Real "fit" tags per application — category/follower-tier/platform match
 *  against the campaign brief, rating history, past collaboration count,
 *  whether this creator has worked with THIS brand before, and whether
 *  their quote fits the per-creator budget. Cross-creator reads (ratings,
 *  collaboration history with other brands) go through the admin client
 *  the same way getApplicantProfiles does — scoped to non-financial
 *  aggregate signals only, never wallet/payout data. */
export async function getApplicationFitTags(brandId: string, applications: BrandApplicationRow[]): Promise<Map<string, string[]>> {
  if (!applications.length) return new Map();
  const supabase = await createClient();
  const admin = createAdminClient();

  const creatorIds = Array.from(new Set(applications.map((a) => a.creator_id)));
  const campaignIds = Array.from(new Set(applications.map((a) => a.campaign_id)));

  const [{ data: campaignRows }, { data: creatorProfiles }, { data: socialRows }, { data: reviewRows }, { data: collabRows }, tiers] = await Promise.all([
    supabase.from("campaigns").select("id, category, follower_tier, platforms").in("id", campaignIds),
    admin.from("profiles").select("id, category").in("id", creatorIds),
    admin.from("social_accounts").select("creator_id, platform, handle, followers, engagement").in("creator_id", creatorIds),
    admin.from("reviews").select("reviewee_id, rating").in("reviewee_id", creatorIds),
    admin.from("collaborations").select("creator_id, brand_id, stage").in("creator_id", creatorIds),
    getFollowerTiers(),
  ]);

  const campaignMetaById = new Map((campaignRows ?? []).map((c) => [c.id, c]));
  const categoryByCreatorId = new Map((creatorProfiles ?? []).map((p) => [p.id, p.category]));

  const socialByCreatorId = new Map<string, { platform: string; handle: string | null; followers: number; engagement: number }[]>();
  for (const row of socialRows ?? []) {
    const arr = socialByCreatorId.get(row.creator_id) ?? [];
    arr.push(row);
    socialByCreatorId.set(row.creator_id, arr);
  }

  const ratingsByCreatorId = new Map<string, number[]>();
  for (const row of reviewRows ?? []) {
    const arr = ratingsByCreatorId.get(row.reviewee_id) ?? [];
    arr.push(Number(row.rating));
    ratingsByCreatorId.set(row.reviewee_id, arr);
  }

  const completedCountByCreatorId = new Map<string, number>();
  const brandCollabCountByCreatorId = new Map<string, number>();
  for (const row of collabRows ?? []) {
    if (row.stage === "completion" || row.stage === "rating") {
      completedCountByCreatorId.set(row.creator_id, (completedCountByCreatorId.get(row.creator_id) ?? 0) + 1);
    }
    if (row.brand_id === brandId) {
      brandCollabCountByCreatorId.set(row.creator_id, (brandCollabCountByCreatorId.get(row.creator_id) ?? 0) + 1);
    }
  }

  const result = new Map<string, string[]>();
  for (const app of applications) {
    const campaign = campaignMetaById.get(app.campaign_id);
    const accounts = socialByCreatorId.get(app.creator_id) ?? [];
    const totalFollowers = accounts.reduce((s, a) => s + a.followers, 0);
    const ratings = ratingsByCreatorId.get(app.creator_id) ?? [];
    const avgRating = ratings.length ? ratings.reduce((s, r) => s + r, 0) / ratings.length : null;
    const perCreatorBudget = app.campaign.creator_slots > 0 && app.campaign.budget ? app.campaign.budget / app.campaign.creator_slots : null;

    const signals: ApplicationFitSignals = {
      categoryMatch: !!campaign?.category && categoryByCreatorId.get(app.creator_id) === campaign.category,
      followerTierMatch: !!campaign?.follower_tier && tierForFollowers(totalFollowers, tiers) === campaign.follower_tier,
      platformOverlap: (campaign?.platforms ?? []).filter((p: string) => accounts.some((a) => a.platform === p)).length,
      avgRating,
      reviewCount: ratings.length,
      completedCollabs: completedCountByCreatorId.get(app.creator_id) ?? 0,
      returningCreator: (brandCollabCountByCreatorId.get(app.creator_id) ?? 0) > 0,
      withinBudget: perCreatorBudget !== null && app.quote !== null ? Number(app.quote) <= perCreatorBudget : null,
      weightedEngagementPct: weightedEngagement(accounts),
    };

    result.set(app.id, computeApplicationTags(signals));
  }

  return result;
}
