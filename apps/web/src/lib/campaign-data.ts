import { createClient } from "@/lib/supabase/server";
import type { CampaignBriefType } from "@brandgills/shared";

export interface CampaignBrief {
  id: string;
  brand_id: string;
  title: string;
  description: string | null;
  campaign_type: CampaignBriefType;
  status: string;
  budget: number | null;
  category: string | null;
  creator_slots: number;
  platforms: string[];
  location: string | null;
  follower_tier: string | null;
  execution_mode: string | null;
  deliverables: string[];
  content_requirements: { format: string; [key: string]: string }[];
  cover_url: string | null;
  start_date: string | null;
  application_deadline: string | null;
  created_at: string;
}

const CAMPAIGN_COLUMNS =
  "id, brand_id, title, description, campaign_type, status, budget, category, creator_slots, platforms, location, follower_tier, execution_mode, deliverables, content_requirements, cover_url, start_date, application_deadline, created_at";

export async function getBrandCampaigns(brandId: string): Promise<CampaignBrief[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("campaigns")
    .select(CAMPAIGN_COLUMNS)
    .eq("brand_id", brandId)
    .order("created_at", { ascending: false });
  return (data as CampaignBrief[] | null) ?? [];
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
