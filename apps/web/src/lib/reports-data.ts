import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

const COMPLETED_STAGES = new Set(["completion", "rating"]);
const CANCELLED_STAGES = new Set(["declined", "cancelled"]);
const INACTIVE_CAMPAIGN_STATUSES = new Set(["completed", "cancelled", "archived", "draft"]);

export interface BrandCampaignReportRow {
  id: string;
  title: string;
  status: string;
  budget: number;
  slots: number;
  applications: number;
  createdAt: string;
}

export interface BrandReportSummary {
  totalCampaigns: number;
  activeCampaigns: number;
  completedCampaigns: number;
  totalApplications: number;
  acceptedApplications: number;
  totalCollaborations: number;
  completedCollaborations: number;
  totalCommittedValue: number;
  totalReleasedValue: number;
  campaigns: BrandCampaignReportRow[];
}

export async function getBrandReportSummary(brandId: string): Promise<BrandReportSummary> {
  const supabase = await createClient();

  const [{ data: campaigns }, { data: collabs }] = await Promise.all([
    supabase.from("campaigns").select("id, title, status, budget, creator_slots, created_at").eq("brand_id", brandId).order("created_at", { ascending: false }),
    supabase.from("collaborations").select("id, stage, amount").eq("brand_id", brandId),
  ]);

  const campaignRows = campaigns ?? [];
  const campaignIds = campaignRows.map((c) => c.id);
  const { data: apps } = campaignIds.length
    ? await supabase.from("campaign_applications").select("campaign_id, status").in("campaign_id", campaignIds)
    : { data: [] as { campaign_id: string; status: string }[] };

  const appsByCampaign = new Map<string, number>();
  for (const a of apps ?? []) {
    appsByCampaign.set(a.campaign_id, (appsByCampaign.get(a.campaign_id) ?? 0) + 1);
  }

  const collabRows = collabs ?? [];
  const collabIds = collabRows.map((c) => c.id);
  // Payout transactions are credited to the creator's profile_id, unreadable
  // under the brand's own RLS session — same scoped admin read as Payments.
  const { data: payoutTx } = collabIds.length
    ? await createAdminClient().from("wallet_transactions").select("collaboration_id, amount").in("collaboration_id", collabIds).eq("type", "collaboration_payout")
    : { data: [] as { collaboration_id: string | null; amount: number }[] };

  return {
    totalCampaigns: campaignRows.length,
    activeCampaigns: campaignRows.filter((c) => !INACTIVE_CAMPAIGN_STATUSES.has(c.status)).length,
    completedCampaigns: campaignRows.filter((c) => c.status === "completed").length,
    totalApplications: (apps ?? []).length,
    acceptedApplications: (apps ?? []).filter((a) => a.status === "selected").length,
    totalCollaborations: collabRows.length,
    completedCollaborations: collabRows.filter((c) => COMPLETED_STAGES.has(c.stage)).length,
    totalCommittedValue: collabRows.filter((c) => !CANCELLED_STAGES.has(c.stage)).reduce((s, c) => s + Number(c.amount ?? 0), 0),
    totalReleasedValue: (payoutTx ?? []).reduce((s, t) => s + Number(t.amount ?? 0), 0),
    campaigns: campaignRows.map((c) => ({
      id: c.id,
      title: c.title,
      status: c.status,
      budget: Number(c.budget ?? 0),
      slots: c.creator_slots,
      applications: appsByCampaign.get(c.id) ?? 0,
      createdAt: c.created_at,
    })),
  };
}
