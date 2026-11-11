import { createClient } from "@/lib/supabase/server";
import { CAMPAIGN_TYPE_META } from "@brandgills/shared";
import { CLOSED_CAMPAIGN_STATUSES, invitableCampaigns } from "@/lib/campaign-invite-rules";

export { CLOSED_CAMPAIGN_STATUSES };

export interface InviteCampaignOption {
  id: string;
  title: string;
  typeLabel: string;
}

/** The brand's other live campaigns this creator isn't already part of: what it can invite them to from the chat. */
export async function getCampaignsToInvite(brandId: string, creatorId: string): Promise<InviteCampaignOption[]> {
  const supabase = await createClient();
  const [{ data: campaigns }, { data: collabs }, { data: applications }] = await Promise.all([
    supabase
      .from("campaigns")
      .select("id, title, campaign_type, status, archived_at")
      .eq("brand_id", brandId)
      .is("archived_at", null)
      .not("status", "in", `(${CLOSED_CAMPAIGN_STATUSES.join(",")})`)
      .order("created_at", { ascending: false })
      .limit(100),
    supabase.from("collaborations").select("campaign_id, stage").eq("brand_id", brandId).eq("creator_id", creatorId).not("campaign_id", "is", null),
    supabase.from("campaign_applications").select("campaign_id").eq("creator_id", creatorId),
  ]);
  return invitableCampaigns(campaigns ?? [], collabs ?? [], (applications ?? []) as { campaign_id: string }[])
    .map((c) => ({ id: c.id, title: c.title, typeLabel: CAMPAIGN_TYPE_META[c.campaign_type as keyof typeof CAMPAIGN_TYPE_META]?.label ?? "Campaign" }));
}
