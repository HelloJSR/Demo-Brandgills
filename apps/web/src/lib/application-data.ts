import { createClient } from "@/lib/supabase/server";
import type { CampaignBrief } from "@/lib/campaign-data";
import type { ApplicationStatus } from "@brandgills/shared";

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
}

/** Every application submitted to any of this brand's campaign briefs. */
export async function getBrandApplications(brandId: string): Promise<BrandApplicationRow[]> {
  const supabase = await createClient();
  const { data: campaigns } = await supabase.from("campaigns").select("id, title, budget, creator_slots").eq("brand_id", brandId);
  if (!campaigns || campaigns.length === 0) return [];

  const campaignById = new Map(campaigns.map((c) => [c.id, c]));
  const { data: applications } = await supabase
    .from("campaign_applications")
    .select("id, campaign_id, creator_id, status, quote, notes, applied_at")
    .in("campaign_id", campaigns.map((c) => c.id))
    .order("applied_at", { ascending: false });

  return (applications ?? []).map((a) => ({ ...a, campaign: campaignById.get(a.campaign_id)! })) as BrandApplicationRow[];
}
