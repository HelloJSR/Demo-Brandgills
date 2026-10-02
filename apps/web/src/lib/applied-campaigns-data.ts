import { createClient } from "@/lib/supabase/server";
import { getPublicProfilesByIds } from "@/lib/collaboration-data";
import type { CampaignBrief } from "@/lib/campaign-data";
import type { ApplicationStatus } from "@brandgills/shared";

export type AppliedDisplayStatus = "pending" | "accepted" | "rejected" | "completed";

export interface AppliedCampaignRow {
  applicationId: string;
  campaign: CampaignBrief;
  brandName: string;
  brandLogoUrl: string | null;
  /** BrandGills-approved brand account. */
  brandVerified: boolean;
  status: ApplicationStatus;
  displayStatus: AppliedDisplayStatus;
  quote: number | null;
  appliedAt: string;
  collaborationId: string | null;
}

const COMPLETED_STAGES = new Set(["completion", "rating"]);

function deriveDisplayStatus(status: ApplicationStatus, collabStage: string | null): AppliedDisplayStatus {
  if (status === "rejected" || status === "withdrawn") return "rejected";
  if (status === "selected") return collabStage && COMPLETED_STAGES.has(collabStage) ? "completed" : "accepted";
  return "pending"; // applied | under_review
}

export async function getAppliedCampaigns(creatorId: string): Promise<AppliedCampaignRow[]> {
  const supabase = await createClient();

  const { data: applications } = await supabase
    .from("campaign_applications")
    .select("id, campaign_id, status, quote, applied_at")
    .eq("creator_id", creatorId)
    .order("applied_at", { ascending: false });
  const apps = applications ?? [];
  if (!apps.length) return [];

  const campaignIds = Array.from(new Set(apps.map((a) => a.campaign_id)));
  const [{ data: campaignRows }, { data: collabRows }] = await Promise.all([
    supabase
      .from("campaigns")
      .select(
        "id, brand_id, title, description, campaign_type, status, budget, category, creator_slots, platforms, location, follower_tier, execution_mode, deliverables, content_requirements, cover_url, start_date, application_deadline, created_at",
      )
      .in("id", campaignIds),
    supabase.from("collaborations").select("id, campaign_id, stage").eq("creator_id", creatorId).in("campaign_id", campaignIds),
  ]);

  const campaignById = new Map((campaignRows as CampaignBrief[] | null ?? []).map((c) => [c.id, c]));
  const collabByCampaign = new Map((collabRows ?? []).map((c) => [c.campaign_id as string, c]));
  const brandById = await getPublicProfilesByIds(Array.from(new Set((campaignRows ?? []).map((c) => c.brand_id))));

  return apps
    .map((a) => {
      const campaign = campaignById.get(a.campaign_id);
      if (!campaign) return null;
      const collab = collabByCampaign.get(a.campaign_id);
      const brand = brandById.get(campaign.brand_id);
      return {
        applicationId: a.id,
        campaign,
        brandName: brand?.business_name || brand?.full_name || "A brand",
        brandLogoUrl: brand?.avatarUrl ?? null,
        brandVerified: !!brand?.verified,
        status: a.status as ApplicationStatus,
        displayStatus: deriveDisplayStatus(a.status as ApplicationStatus, collab?.stage ?? null),
        quote: a.quote,
        appliedAt: a.applied_at,
        collaborationId: collab?.id ?? null,
      };
    })
    .filter((r): r is AppliedCampaignRow => r !== null);
}
