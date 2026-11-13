import { createClient } from "@/lib/supabase/server";
import type { CampaignBriefType, CampaignEligibility } from "@brandgills/shared";

export interface CampaignBrief {
  id: string;
  brand_id: string;
  title: string;
  description: string | null;
  campaign_type: CampaignBriefType;
  visibility: "public" | "invite_only" | "private";
  status: string;
  budget: number | null;
  category: string | null;
  creator_slots: number;
  platforms: string[];
  location: string | null;
  follower_tier: string | null;
  execution_mode: string | null;
  visit_location: string | null;
  visit_date: string | null;
  visit_time: string | null;
  eligibility: CampaignEligibility;
  deliverables: string[];
  content_requirements: { format: string; [key: string]: string }[];
  cover_url: string | null;
  start_date: string | null;
  end_date?: string | null;
  application_deadline: string | null;
  created_at: string;
  /** Set when the brand archived it (migration 0046). */
  archived_at?: string | null;
}

export const CAMPAIGN_COLUMNS =
  "id, brand_id, title, description, campaign_type, visibility, status, budget, category, creator_slots, platforms, location, follower_tier, execution_mode, visit_location, visit_date, visit_time, eligibility, deliverables, content_requirements, cover_url, start_date, end_date, application_deadline, created_at";

export async function getBrandCampaigns(brandId: string): Promise<CampaignBrief[]> {
  const supabase = await createClient();
  const query = (cols: string) => supabase.from("campaigns").select(cols).eq("brand_id", brandId).order("created_at", { ascending: false });
  // Before migration 0046 there's no archived_at column — fall back to the base columns.
  const first = await query(`${CAMPAIGN_COLUMNS}, archived_at`);
  let data = first.data;
  if (first.error) data = (await query(CAMPAIGN_COLUMNS)).data;
  return (data as unknown as CampaignBrief[] | null) ?? [];
}

/** A single campaign, scoped to its owning brand — returns null both when
    the campaign doesn't exist and when it belongs to a different brand, so
    the caller can't tell those two cases apart from the outside. */
export async function getBrandCampaignById(brandId: string, campaignId: string): Promise<CampaignBrief | null> {
  const supabase = await createClient();
  const query = (cols: string) => supabase.from("campaigns").select(cols).eq("id", campaignId).eq("brand_id", brandId).maybeSingle();
  const first = await query(`${CAMPAIGN_COLUMNS}, archived_at`);
  let data = first.data;
  if (first.error) data = (await query(CAMPAIGN_COLUMNS)).data;
  return (data as unknown as CampaignBrief | null) ?? null;
}

export interface CampaignMetrics {
  activeCount: number;
  escrowLocked: number;
  slotsTotal: number;
}

export function summarizeCampaigns(campaigns: CampaignBrief[]): CampaignMetrics {
  const active = campaigns.filter((c) => !["completed", "cancelled", "archived"].includes(c.status));
  return {
    activeCount: active.length,
    escrowLocked: active.reduce((s, c) => s + Number(c.budget ?? 0), 0),
    slotsTotal: active.reduce((s, c) => s + Number(c.creator_slots ?? 0), 0),
  };
}
