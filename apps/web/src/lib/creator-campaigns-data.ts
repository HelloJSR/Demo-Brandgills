import { createClient } from "@/lib/supabase/server";
import { deadlinePassed } from "@/lib/campaign-deadline";
import { getFeatured } from "@/lib/featured";
import { getPublicProfilesByIds } from "@/lib/collaboration-data";
import { meetsFollowerRequirement } from "@/lib/creator-stats";
import { CAMPAIGN_COLUMNS as FULL_CAMPAIGN_COLUMNS, type CampaignBrief } from "@/lib/campaign-data";
import { accessCost, type CollabStage } from "@brandgills/shared";
import { computeFit, loadFitProfile } from "@/lib/campaign-insights";
import { accessRulesFor, brandIdentityRuleFor, getUnlockedTargets, maskName } from "@/lib/access";

export type CampaignBoardStatus = "open" | "applied" | "active" | "completed" | "rejected";

export interface CampaignBoardItem {
  campaign: CampaignBrief;
  /** Real brand name, or a placeholder while the brand is locked. */
  brandName: string;
  /** Access Control: brand identity hidden until the creator unlocks it. */
  brandLocked: boolean;
  /** Brand logo — null while the brand is locked. */
  brandLogoUrl: string | null;
  /** BrandGills-approved brand account (never shown while locked). */
  brandVerified: boolean;
  /** Picked by the admin (Admin → Featured): listed first, with a Featured badge. */
  brandFeatured?: boolean;
  /** The admin's position among featured brands (1 = first). */
  brandFeaturedRank?: number | null;
  /** Credits to unlock the brand (0 = free one-click reveal). */
  brandUnlockCost: number;
  status: CampaignBoardStatus;
  applicationId: string | null;
  collaborationId: string | null;
  collabStage: CollabStage | null;
  /** The brand accepted, but both sides haven't signed the agreement yet — the campaign stays on Find Collaborations until they do. */
  awaitingAgreement: boolean;
  applicantCount: number;
  /** 0-100 from the creator's real stats vs the brief (null = nothing to judge). */
  fitScore: number | null;
}

export interface CampaignDetail extends CampaignBoardItem {
  brandCategory: string | null;
  brandCampaignCount: number;
}

export interface CampaignBoardStats {
  activeCount: number;
  deliverablesDueSoon: number;
  openCount: number;
  applicationsCount: number;
  applicationsPendingCount: number;
  potentialEarnings: number;
}

const CAMPAIGN_COLUMNS =
  "id, brand_id, title, description, campaign_type, status, budget, category, creator_slots, platforms, location, follower_tier, eligibility, execution_mode, deliverables, content_requirements, cover_url, start_date, end_date, application_deadline, created_at";


/**
 * Brand identity lock (Admin → Access Control): hidden unless the rule for
 * this campaign type is open, the creator unlocked this campaign, or they're
 * already involved with it (applied / collaborating — they know the brand).
 */
export async function brandLockState(creatorId: string, campaigns: CampaignBrief[], involved: Set<string>) {
  const rules = await accessRulesFor(creatorId);
  const unlocked = await getUnlockedTargets(creatorId, "brand_identity_paid", campaigns.map((c) => c.id));
  const unlockedBarter = await getUnlockedTargets(creatorId, "brand_identity_barter", campaigns.map((c) => c.id));
  return (c: CampaignBrief) => {
    const ruleKey = brandIdentityRuleFor(c.campaign_type);
    const rule = rules[ruleKey];
    const isUnlocked = ruleKey === "brand_identity_barter" ? unlockedBarter.has(c.id) : unlocked.has(c.id);
    const locked = rule.locked && !isUnlocked && !involved.has(c.id);
    return { locked, cost: accessCost(rule) };
  };
}

const COMPLETED_STAGES = new Set(["completion", "rating"]);
const TERMINAL_STAGES = new Set(["declined", "cancelled"]);

/**
 * Where a campaign sits for this creator. A collaboration only counts as
 * active/completed (→ My Collaborations) once BOTH sides signed the agreement;
 * until then it stays on Find Collaborations as "applied" (or "rejected" if it
 * fell through before signing).
 */
function boardStatus(
  collab: { stage: string } | undefined,
  signedBoth: boolean,
  app: { status: string } | undefined,
): { status: CampaignBoardStatus; awaitingAgreement: boolean } {
  if (collab && signedBoth) return { status: COMPLETED_STAGES.has(collab.stage) ? "completed" : "active", awaitingAgreement: false };
  if (collab && TERMINAL_STAGES.has(collab.stage)) return { status: "rejected", awaitingAgreement: false };
  if (collab) return { status: "applied", awaitingAgreement: true };
  if (app) return { status: app.status === "rejected" ? "rejected" : "applied", awaitingAgreement: false };
  return { status: "open", awaitingAgreement: false };
}

async function signedCollabIds(supabase: Awaited<ReturnType<typeof createClient>>, collabIds: string[]): Promise<Set<string>> {
  if (!collabIds.length) return new Set();
  const { data } = await supabase
    .from("agreements")
    .select("collaboration_id")
    .in("collaboration_id", collabIds)
    .not("signed_brand_at", "is", null)
    .not("signed_creator_at", "is", null);
  return new Set((data ?? []).map((a) => a.collaboration_id as string));
}

export interface CreatorRequest {
  collaborationId: string;
  brandName: string;
  brandLogoUrl: string | null;
  /** The invite-only campaign it came from; null for a direct invitation. */
  campaignTitle: string | null;
  amount: number | null;
  deadline: string | null;
  platform: string | null;
  createdAt: string;
  /** The creator still has to accept or decline; otherwise the agreement is the next step. */
  needsReply: boolean;
}

/**
 * What brands sent this creator directly. An invitation waiting for an answer, and a
 * direct invitation accepted but not signed yet, belong nowhere else: My Collaborations
 * only lists signed work, and a campaign's accepted deals are under Applied.
 */
export async function getCreatorRequests(creatorId: string): Promise<CreatorRequest[]> {
  const supabase = await createClient();
  const { data: collabs } = await supabase
    .from("collaborations")
    .select("id, campaign_id, brand_id, stage, amount, deadline, platform, created_at")
    .eq("creator_id", creatorId)
    .not("stage", "in", "(declined,cancelled)")
    .order("created_at", { ascending: false });
  const rows = collabs ?? [];
  if (!rows.length) return [];
  const signed = await signedCollabIds(supabase, rows.map((c) => c.id));
  const open = rows.filter((c) => !signed.has(c.id) && (c.stage === "invitation" || !c.campaign_id));
  if (!open.length) return [];

  const campaignIds = open.map((c) => c.campaign_id).filter((id): id is string => !!id);
  const [brands, { data: campaigns }] = await Promise.all([
    getPublicProfilesByIds(Array.from(new Set(open.map((c) => c.brand_id)))),
    campaignIds.length ? supabase.from("campaigns").select("id, title").in("id", campaignIds) : Promise.resolve({ data: [] as { id: string; title: string }[] }),
  ]);
  const titleOf = new Map((campaigns ?? []).map((c) => [c.id, c.title]));
  return open.map((c) => {
    const brand = brands.get(c.brand_id);
    return {
      collaborationId: c.id,
      brandName: brand?.business_name || brand?.full_name || "A brand",
      brandLogoUrl: brand?.avatarUrl ?? null,
      campaignTitle: c.campaign_id ? (titleOf.get(c.campaign_id) ?? null) : null,
      amount: c.amount === null ? null : Number(c.amount),
      deadline: c.deadline,
      platform: c.platform,
      createdAt: c.created_at,
      needsReply: c.stage === "invitation",
    };
  });
}

export async function getCreatorCampaignBoard(creatorId: string): Promise<{ items: CampaignBoardItem[]; stats: CampaignBoardStats }> {
  const supabase = await createClient();

  const [{ data: openCampaigns }, { data: applications }, { data: collabs }, { data: socialAccounts }, fitProfile] = await Promise.all([
    supabase
      .from("campaigns")
      .select(CAMPAIGN_COLUMNS)
      .eq("visibility", "public")
      .in("status", ["published", "applications_open"])
      .order("created_at", { ascending: false }),
    supabase.from("campaign_applications").select("id, campaign_id, status").eq("creator_id", creatorId),
    supabase.from("collaborations").select("id, campaign_id, brand_id, stage, amount, deadline").eq("creator_id", creatorId).not("campaign_id", "is", null),
    supabase.from("social_accounts").select("followers").eq("creator_id", creatorId),
    loadFitProfile(creatorId),
  ]);
  const creatorFollowers = (socialAccounts ?? []).reduce((s, a) => s + (a.followers ?? 0), 0);

  const apps = applications ?? [];
  const collabRows = collabs ?? [];
  const appliedByCampaign = new Map(apps.map((a) => [a.campaign_id, a]));
  const collabByCampaign = new Map(collabRows.map((c) => [c.campaign_id as string, c]));

  // Fired now so it overlaps with the extraCampaigns/brandById/everyApplication
  // chain below instead of adding another sequential round-trip at the end —
  // it only depends on collabRows, which is already in hand.
  const collabIds = collabRows.map((c) => c.id);
  const signedIds = await signedCollabIds(supabase, collabIds);
  const deliverablesPromise = collabIds.length
    ? supabase.from("deliverables").select("due_date, status").in("collaboration_id", collabIds).neq("status", "approved")
    : Promise.resolve({ data: [] as { due_date: string | null; status: string }[] });

  // A campaign the creator has a live collaboration on might no longer be in
  // the public "open" list (brand closed it) — fetch those specifically so
  // active/completed work never silently disappears from the board.
  const openIds = new Set((openCampaigns ?? []).map((c) => c.id));
  const missingIds = collabRows.map((c) => c.campaign_id).filter((id): id is string => !!id && !openIds.has(id));
  let extraCampaigns: CampaignBrief[] = [];
  if (missingIds.length) {
    const { data } = await supabase.from("campaigns").select(CAMPAIGN_COLUMNS).in("id", missingIds);
    extraCampaigns = (data as CampaignBrief[] | null) ?? [];
  }
  // Hide open campaigns whose follower requirement this creator doesn't
  // meet — but never hide one they've already applied to or collaborated
  // on, since their follower count may have simply changed since then.
  // Campaigns past their "Applications close" date drop off the list too (same exception).
  const eligibleOpenCampaigns = ((openCampaigns as CampaignBrief[] | null) ?? []).filter(
    (c) => appliedByCampaign.has(c.id) || collabByCampaign.has(c.id) || (meetsFollowerRequirement(creatorFollowers, c.follower_tier, c.eligibility, fitProfile.tiers) && !deadlinePassed(c.application_deadline)),
  );
  const allCampaigns = [...eligibleOpenCampaigns, ...extraCampaigns];

  const brandIds = Array.from(new Set(allCampaigns.map((c) => c.brand_id)));
  const allCampaignIds = allCampaigns.map((c) => c.id);

  const involved = new Set([...appliedByCampaign.keys(), ...collabByCampaign.keys()]);
  const [brandById, { data: everyApplication }, lockFor, featured] = await Promise.all([
    getPublicProfilesByIds(brandIds),
    allCampaignIds.length
      ? supabase.from("campaign_applications").select("campaign_id").in("campaign_id", allCampaignIds)
      : Promise.resolve({ data: [] as { campaign_id: string }[] }),
    brandLockState(creatorId, allCampaigns, involved),
    getFeatured(["brand"]),
  ]);
  const applicantCountByCampaign = new Map<string, number>();
  for (const a of everyApplication ?? []) {
    applicantCountByCampaign.set(a.campaign_id, (applicantCountByCampaign.get(a.campaign_id) ?? 0) + 1);
  }

  const items: CampaignBoardItem[] = allCampaigns.map((c) => {
    const collab = collabByCampaign.get(c.id);
    const app = appliedByCampaign.get(c.id);
    const { status, awaitingAgreement } = boardStatus(collab, !!collab && signedIds.has(collab.id), app);
    const brand = brandById.get(c.brand_id);
    const lock = lockFor(c);
    return {
      campaign: c,
      brandName: lock.locked ? maskName(brand?.business_name || brand?.full_name) : brand?.business_name || brand?.full_name || "A brand",
      brandLocked: lock.locked,
      brandLogoUrl: lock.locked ? null : (brand?.avatarUrl ?? null),
      brandVerified: !lock.locked && !!brand?.verified,
      brandFeatured: featured.has(c.brand_id),
      brandFeaturedRank: featured.get(c.brand_id)?.rank ?? null,
      brandUnlockCost: lock.cost,
      status,
      applicationId: app?.id ?? null,
      collaborationId: collab?.id ?? null,
      collabStage: (collab?.stage as CollabStage) ?? null,
      awaitingAgreement,
      applicantCount: applicantCountByCampaign.get(c.id) ?? 0,
      fitScore: computeFit(c, fitProfile).score,
    };
  });

  const activeCount = items.filter((i) => i.status === "active").length;
  const openCount = items.filter((i) => i.status === "open").length;
  const applicationsCount = apps.length;
  const applicationsPendingCount = apps.filter((a) => a.status === "applied" || a.status === "under_review").length;
  const potentialEarnings = collabRows
    .filter((c) => !COMPLETED_STAGES.has(c.stage) && !TERMINAL_STAGES.has(c.stage))
    .reduce((s, c) => s + Number(c.amount ?? 0), 0);

  let deliverablesDueSoon = 0;
  {
    const { data: dueSoon } = await deliverablesPromise;
    const now = new Date();
    const soon = new Date();
    soon.setDate(now.getDate() + 14);
    deliverablesDueSoon = (dueSoon ?? []).filter((d) => d.due_date && new Date(d.due_date) >= now && new Date(d.due_date) <= soon).length;
  }

  return {
    items,
    stats: { activeCount, deliverablesDueSoon, openCount, applicationsCount, applicationsPendingCount, potentialEarnings },
  };
}

/** Full brief for a single campaign, with this creator's status on it and honest brand context (no fabricated verification/rating). */
export async function getCampaignDetailForCreator(campaignId: string, creatorId: string): Promise<CampaignDetail | null> {
  const supabase = await createClient();

  const { data: campaign } = await supabase.from("campaigns").select(FULL_CAMPAIGN_COLUMNS).eq("id", campaignId).maybeSingle();
  if (!campaign) return null;
  const c = campaign as CampaignBrief;

  const [{ data: app }, { data: collab }, { data: allApps }, { count: brandCampaignCount }] = await Promise.all([
    supabase.from("campaign_applications").select("id, status").eq("campaign_id", campaignId).eq("creator_id", creatorId).maybeSingle(),
    supabase.from("collaborations").select("id, stage").eq("campaign_id", campaignId).eq("creator_id", creatorId).maybeSingle(),
    supabase.from("campaign_applications").select("id").eq("campaign_id", campaignId),
    supabase.from("campaigns").select("id", { count: "exact", head: true }).eq("brand_id", c.brand_id),
  ]);

  const involved = new Set<string>(app || collab ? [c.id] : []);
  const [brandById, lockFor] = await Promise.all([getPublicProfilesByIds([c.brand_id]), brandLockState(creatorId, [c], involved)]);
  const brand = brandById.get(c.brand_id);
  const lock = lockFor(c);

  const signedIds = await signedCollabIds(supabase, collab ? [collab.id] : []);
  const { status, awaitingAgreement } = boardStatus(collab ?? undefined, !!collab && signedIds.has(collab.id), app ?? undefined);

  return {
    campaign: c,
    brandName: lock.locked ? maskName(brand?.business_name || brand?.full_name) : brand?.business_name || brand?.full_name || "A brand",
    brandLocked: lock.locked,
    brandLogoUrl: lock.locked ? null : (brand?.avatarUrl ?? null),
    brandVerified: !lock.locked && !!brand?.verified,
    brandUnlockCost: lock.cost,
    brandCategory: brand?.category ?? null,
    status,
    applicationId: app?.id ?? null,
    collaborationId: collab?.id ?? null,
    collabStage: (collab?.stage as CollabStage) ?? null,
    awaitingAgreement,
    applicantCount: (allApps ?? []).length,
    brandCampaignCount: brandCampaignCount ?? 0,
    // The detail page computes the full fit checklist itself.
    fitScore: null,
  };
}
