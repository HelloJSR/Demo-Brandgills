import { createClient } from "@/lib/supabase/server";
import { getPublicProfilesByIds } from "@/lib/collaboration-data";
import type { CollabStage } from "@brandgills/shared";

export interface DeliverableRow {
  id: string;
  type: string;
  status: string;
  due_date: string | null;
}

export interface DeliverableGroup {
  collaborationId: string;
  brandId: string;
  brandName: string;
  brandCategory: string | null;
  campaignTitle: string;
  coverUrl: string | null;
  contractId: string;
  stage: CollabStage;
  deliverables: DeliverableRow[];
  requiredServices: string[];
  totalRequired: number;
  totalDone: number;
  payout: number;
  deadline: string | null;
}

function synthesizeContractId(collabId: string, createdAt: string) {
  const year = new Date(createdAt).getFullYear();
  return `BG-${year}-${collabId.replace(/-/g, "").slice(0, 4).toUpperCase()}`;
}

export async function getCreatorDeliverableGroups(creatorId: string): Promise<DeliverableGroup[]> {
  const supabase = await createClient();

  const { data: collabs } = await supabase
    .from("collaborations")
    .select("id, brand_id, campaign_id, amount, deadline, stage, created_at")
    .eq("creator_id", creatorId)
    .order("created_at", { ascending: false });
  if (!collabs || collabs.length === 0) return [];

  const collabIds = collabs.map((c) => c.id);
  const campaignIds = Array.from(new Set(collabs.map((c) => c.campaign_id).filter(Boolean))) as string[];
  const brandIds = Array.from(new Set(collabs.map((c) => c.brand_id)));

  const [{ data: deliverableRows }, campaignsResult, brandById, { data: agreements }] = await Promise.all([
    supabase.from("deliverables").select("id, collaboration_id, type, status, due_date").in("collaboration_id", collabIds),
    campaignIds.length
      ? supabase.from("campaigns").select("id, title, deliverables, cover_url").in("id", campaignIds)
      : Promise.resolve({ data: [] as { id: string; title: string; deliverables: string[]; cover_url: string | null }[] }),
    getPublicProfilesByIds(brandIds),
    supabase.from("agreements").select("collaboration_id, deliverables_text").in("collaboration_id", collabIds),
  ]);
  const campaigns = campaignsResult.data ?? [];

  const campaignById = new Map(campaigns.map((c) => [c.id, c]));
  const agreementByCollab = new Map((agreements ?? []).map((a) => [a.collaboration_id, a.deliverables_text]));
  const deliverablesByCollab = new Map<string, DeliverableRow[]>();
  for (const d of deliverableRows ?? []) {
    const arr = deliverablesByCollab.get(d.collaboration_id) ?? [];
    arr.push(d);
    deliverablesByCollab.set(d.collaboration_id, arr);
  }

  return collabs.map((c) => {
    const brand = brandById.get(c.brand_id);
    const campaign = c.campaign_id ? campaignById.get(c.campaign_id) : undefined;
    const ds = deliverablesByCollab.get(c.id) ?? [];
    const requiredServices = campaign?.deliverables?.length
      ? campaign.deliverables
      : agreementByCollab.get(c.id)
        ? [agreementByCollab.get(c.id) as string]
        : [];

    return {
      collaborationId: c.id,
      brandId: c.brand_id,
      brandName: brand?.business_name || brand?.full_name || "Brand",
      brandCategory: brand?.category ?? null,
      campaignTitle: campaign?.title || "Direct Collaboration",
      coverUrl: campaign?.cover_url ?? null,
      contractId: synthesizeContractId(c.id, c.created_at),
      stage: c.stage as CollabStage,
      deliverables: ds,
      requiredServices,
      totalRequired: Math.max(requiredServices.length, ds.length, 1),
      totalDone: ds.filter((d) => d.status === "approved").length,
      payout: Number(c.amount ?? 0),
      deadline: c.deadline,
    };
  });
}
