import { createClient } from "@/lib/supabase/server";
import { getPublicProfilesByIds } from "@/lib/collaboration-data";
import { meetsFollowerRequirement } from "@/lib/creator-stats";
import type { CampaignBrief } from "@/lib/campaign-data";
import type { CollabStage } from "@brandgills/shared";

export type CampaignBoardStatus = "open" | "applied" | "active" | "completed" | "rejected";

export interface CampaignBoardItem {
  campaign: CampaignBrief;
  brandName: string;
  status: CampaignBoardStatus;
  applicationId: string | null;
  collaborationId: string | null;
  collabStage: CollabStage | null;
  applicantCount: number;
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
  "id, brand_id, title, description, campaign_type, status, budget, category, creator_slots, platforms, location, follower_tier, eligibility, execution_mode, deliverables, content_requirements, cover_url, start_date, application_deadline, created_at";

const COMPLETED_STAGES = new Set(["completion", "rating"]);
const TERMINAL_STAGES = new Set(["declined", "cancelled"]);

export async function getCreatorCampaignBoard(creatorId: string): Promise<{ items: CampaignBoardItem[]; stats: CampaignBoardStats }> {
  const supabase = await createClient();

  const [{ data: openCampaigns }, { data: applications }, { data: collabs }, { data: socialAccounts }] = await Promise.all([
    supabase
      .from("campaigns")
      .select(CAMPAIGN_COLUMNS)
      .eq("visibility", "public")
      .in("status", ["published", "applications_open"])
      .order("created_at", { ascending: false }),
    supabase.from("campaign_applications").select("id, campaign_id, status").eq("creator_id", creatorId),
    supabase.from("collaborations").select("id, campaign_id, brand_id, stage, amount, deadline").eq("creator_id", creatorId).not("campaign_id", "is", null),
    supabase.from("social_accounts").select("followers").eq("creator_id", creatorId),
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
  const eligibleOpenCampaigns = ((openCampaigns as CampaignBrief[] | null) ?? []).filter(
    (c) => appliedByCampaign.has(c.id) || collabByCampaign.has(c.id) || meetsFollowerRequirement(creatorFollowers, c.follower_tier, c.eligibility),
  );
  const allCampaigns = [...eligibleOpenCampaigns, ...extraCampaigns];

  const brandIds = Array.from(new Set(allCampaigns.map((c) => c.brand_id)));
  const allCampaignIds = allCampaigns.map((c) => c.id);

  const [brandById, { data: everyApplication }] = await Promise.all([
    getPublicProfilesByIds(brandIds),
    allCampaignIds.length
      ? supabase.from("campaign_applications").select("campaign_id").in("campaign_id", allCampaignIds)
      : Promise.resolve({ data: [] as { campaign_id: string }[] }),
  ]);
  const applicantCountByCampaign = new Map<string, number>();
  for (const a of everyApplication ?? []) {
    applicantCountByCampaign.set(a.campaign_id, (applicantCountByCampaign.get(a.campaign_id) ?? 0) + 1);
  }

  const items: CampaignBoardItem[] = allCampaigns.map((c) => {
    const collab = collabByCampaign.get(c.id);
    const app = appliedByCampaign.get(c.id);
    let status: CampaignBoardStatus = "open";
    if (collab) {
      status = COMPLETED_STAGES.has(collab.stage) ? "completed" : "active";
    } else if (app) {
      status = app.status === "rejected" ? "rejected" : "applied";
    }
    const brand = brandById.get(c.brand_id);
    return {
      campaign: c,
      brandName: brand?.business_name || brand?.full_name || "A brand",
      status,
      applicationId: app?.id ?? null,
      collaborationId: collab?.id ?? null,
      collabStage: (collab?.stage as CollabStage) ?? null,
      applicantCount: applicantCountByCampaign.get(c.id) ?? 0,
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

  const { data: campaign } = await supabase.from("campaigns").select(CAMPAIGN_COLUMNS).eq("id", campaignId).maybeSingle();
  if (!campaign) return null;
  const c = campaign as CampaignBrief;

  const [{ data: app }, { data: collab }, { data: allApps }, { count: brandCampaignCount }] = await Promise.all([
    supabase.from("campaign_applications").select("id, status").eq("campaign_id", campaignId).eq("creator_id", creatorId).maybeSingle(),
    supabase.from("collaborations").select("id, stage").eq("campaign_id", campaignId).eq("creator_id", creatorId).maybeSingle(),
    supabase.from("campaign_applications").select("id").eq("campaign_id", campaignId),
    supabase.from("campaigns").select("id", { count: "exact", head: true }).eq("brand_id", c.brand_id),
  ]);

  const brandById = await getPublicProfilesByIds([c.brand_id]);
  const brand = brandById.get(c.brand_id);

  let status: CampaignBoardStatus = "open";
  if (collab) {
    status = COMPLETED_STAGES.has(collab.stage) ? "completed" : "active";
  } else if (app) {
    status = app.status === "rejected" ? "rejected" : "applied";
  }

  return {
    campaign: c,
    brandName: brand?.business_name || brand?.full_name || "A brand",
    brandCategory: brand?.category ?? null,
    status,
    applicationId: app?.id ?? null,
    collaborationId: collab?.id ?? null,
    collabStage: (collab?.stage as CollabStage) ?? null,
    applicantCount: (allApps ?? []).length,
    brandCampaignCount: brandCampaignCount ?? 0,
  };
}
