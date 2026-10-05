import { createClient } from "@/lib/supabase/server";
import { getPublicProfilesByIds } from "@/lib/collaboration-data";
import { contractIdFor } from "@/lib/format";
import type { CollabStage } from "@brandgills/shared";

export interface DeliverableRow {
  id: string;
  type: string;
  status: string;
  due_date: string | null;
}

export interface DeliverableGroup {
  collaborationId: string;
  otherPartyId: string;
  otherPartyName: string;
  otherPartyAvatarUrl: string | null;
  /** Blue tick: the other party is verified by BrandGills. */
  otherPartyVerified: boolean;
  otherPartyCategory: string | null;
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

/** Sidebar nav badge — deliverables waiting on the viewer's own action:
 *  a brand needs to review a submission, a creator needs to act on a
 *  requested revision. */
export async function getDeliverablesActionCount(viewerId: string, viewerRole: "creator" | "brand"): Promise<number> {
  const supabase = await createClient();
  const isBrand = viewerRole === "brand";
  const statuses = isBrand ? ["submitted", "under_review"] : ["revision_requested"];
  // One round-trip (sidebar badge on every page): filter through the join.
  const { count } = await supabase
    .from("deliverables")
    .select("id, collaborations!inner(brand_id, creator_id)", { count: "exact", head: true })
    .eq(isBrand ? "collaborations.brand_id" : "collaborations.creator_id", viewerId)
    .in("status", statuses);
  return count ?? 0;
}

export async function getDeliverableGroups(viewerId: string, viewerRole: "creator" | "brand"): Promise<DeliverableGroup[]> {
  const supabase = await createClient();
  const isBrand = viewerRole === "brand";

  const { data: collabs } = await supabase
    .from("collaborations")
    .select("id, brand_id, creator_id, campaign_id, amount, deadline, stage, created_at")
    .eq(isBrand ? "brand_id" : "creator_id", viewerId)
    .order("created_at", { ascending: false })
    .limit(200);
  if (!collabs || collabs.length === 0) return [];

  const collabIds = collabs.map((c) => c.id);
  const campaignIds = Array.from(new Set(collabs.map((c) => c.campaign_id).filter(Boolean))) as string[];
  const otherPartyIds = Array.from(new Set(collabs.map((c) => (isBrand ? c.creator_id : c.brand_id))));

  const [{ data: deliverableRows }, campaignsResult, otherPartyById, { data: agreements }] = await Promise.all([
    supabase.from("deliverables").select("id, collaboration_id, type, status, due_date").in("collaboration_id", collabIds),
    campaignIds.length
      ? supabase.from("campaigns").select("id, title, deliverables, cover_url").in("id", campaignIds)
      : Promise.resolve({ data: [] as { id: string; title: string; deliverables: string[]; cover_url: string | null }[] }),
    getPublicProfilesByIds(otherPartyIds),
    supabase.from("agreements").select("collaboration_id, deliverables_text, signed_brand_at, signed_creator_at").in("collaboration_id", collabIds),
  ]);
  const campaigns = campaignsResult.data ?? [];

  // A collaboration only appears here once its agreement is signed — by the
  // creator, and so by the brand too (the brand signs before sending it).
  const signedIds = new Set((agreements ?? []).filter((a) => a.signed_brand_at && a.signed_creator_at).map((a) => a.collaboration_id));

  const campaignById = new Map(campaigns.map((c) => [c.id, c]));
  const agreementByCollab = new Map((agreements ?? []).map((a) => [a.collaboration_id, a.deliverables_text]));
  const deliverablesByCollab = new Map<string, DeliverableRow[]>();
  for (const d of deliverableRows ?? []) {
    const arr = deliverablesByCollab.get(d.collaboration_id) ?? [];
    arr.push(d);
    deliverablesByCollab.set(d.collaboration_id, arr);
  }

  return collabs
    .filter((c) => signedIds.has(c.id))
    .map((c) => {
      const otherPartyId = isBrand ? c.creator_id : c.brand_id;
      const otherParty = otherPartyById.get(otherPartyId);
      const campaign = c.campaign_id ? campaignById.get(c.campaign_id) : undefined;
      const ds = deliverablesByCollab.get(c.id) ?? [];
      const requiredServices = campaign?.deliverables?.length
        ? campaign.deliverables
        : agreementByCollab.get(c.id)
          ? [agreementByCollab.get(c.id) as string]
          : [];

      return {
        collaborationId: c.id,
        otherPartyId,
        otherPartyName: otherParty?.business_name || otherParty?.full_name || (isBrand ? "Creator" : "Brand"),
        otherPartyAvatarUrl: otherParty?.avatarUrl ?? null,
        otherPartyVerified: !!otherParty?.verified,
        otherPartyCategory: otherParty?.category ?? null,
        campaignTitle: campaign?.title || "Direct Collaboration",
        coverUrl: campaign?.cover_url ?? null,
        contractId: contractIdFor(c.id, c.created_at),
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
