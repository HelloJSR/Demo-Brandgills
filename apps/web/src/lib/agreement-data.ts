import { createClient } from "@/lib/supabase/server";
import { getPublicProfilesByIds } from "@/lib/collaboration-data";

export type AgreementDisplayStatus = "draft" | "awaiting_signature" | "active" | "completed" | "cancelled";

export interface AgreementRow {
  id: string;
  collaborationId: string;
  brandId: string;
  brandName: string;
  campaignTitle: string | null;
  amount: number;
  status: string;
  displayStatus: AgreementDisplayStatus;
  signedBrandAt: string | null;
  signedCreatorAt: string | null;
  createdAt: string;
}

function deriveDisplayStatus(status: string, signedBrandAt: string | null, signedCreatorAt: string | null, collabStage: string): AgreementDisplayStatus {
  if (status === "cancelled" || status === "expired" || collabStage === "declined" || collabStage === "cancelled") return "cancelled";
  if (collabStage === "completion" || collabStage === "rating") return "completed";
  if (signedBrandAt && signedCreatorAt) return "active";
  if (signedBrandAt || signedCreatorAt) return "awaiting_signature";
  return "draft";
}

export async function getCreatorAgreements(creatorId: string): Promise<AgreementRow[]> {
  const supabase = await createClient();

  const { data: collabs } = await supabase
    .from("collaborations")
    .select("id, campaign_id, brand_id, stage")
    .eq("creator_id", creatorId);
  const collabRows = collabs ?? [];
  if (!collabRows.length) return [];

  const collabById = new Map(collabRows.map((c) => [c.id, c]));
  const [{ data: agreements }, brandById, { data: campaignRows }] = await Promise.all([
    supabase
      .from("agreements")
      .select("id, collaboration_id, amount, status, signed_brand_at, signed_creator_at, created_at")
      .in("collaboration_id", collabRows.map((c) => c.id))
      .order("created_at", { ascending: false }),
    getPublicProfilesByIds(Array.from(new Set(collabRows.map((c) => c.brand_id)))),
    (async () => {
      const campaignIds = collabRows.map((c) => c.campaign_id).filter((id): id is string => !!id);
      if (!campaignIds.length) return { data: [] as { id: string; title: string }[] };
      return supabase.from("campaigns").select("id, title").in("id", campaignIds);
    })(),
  ]);

  const campaignTitleById = new Map((campaignRows ?? []).map((c) => [c.id, c.title]));

  return (agreements ?? []).map((a) => {
    const collab = collabById.get(a.collaboration_id)!;
    const brand = brandById.get(collab.brand_id);
    return {
      id: a.id,
      collaborationId: a.collaboration_id,
      brandId: collab.brand_id,
      brandName: brand?.business_name || brand?.full_name || "A brand",
      campaignTitle: collab.campaign_id ? campaignTitleById.get(collab.campaign_id) ?? null : null,
      amount: Number(a.amount),
      status: a.status,
      displayStatus: deriveDisplayStatus(a.status, a.signed_brand_at, a.signed_creator_at, collab.stage),
      signedBrandAt: a.signed_brand_at,
      signedCreatorAt: a.signed_creator_at,
      createdAt: a.created_at,
    };
  });
}

export interface AgreementDetail {
  id: string;
  collaborationId: string;
  brandId: string;
  creatorId: string;
  brandName: string;
  creatorName: string;
  campaignTitle: string | null;
  campaignDescription: string | null;
  platform: string | null;
  amount: number;
  status: string;
  displayStatus: AgreementDisplayStatus;
  deliverablesText: string | null;
  paymentTerms: string | null;
  usageRights: string | null;
  signedBrandAt: string | null;
  signedCreatorAt: string | null;
  createdAt: string;
  startDate: string | null;
  deadline: string | null;
}

export async function getAgreementDetail(agreementId: string, viewerId: string): Promise<AgreementDetail | null> {
  const supabase = await createClient();

  const { data: agreement } = await supabase
    .from("agreements")
    .select("id, collaboration_id, amount, status, deliverables_text, payment_terms, usage_rights, signed_brand_at, signed_creator_at, created_at")
    .eq("id", agreementId)
    .maybeSingle();
  if (!agreement) return null;

  const { data: collab } = await supabase
    .from("collaborations")
    .select("id, campaign_id, brand_id, creator_id, stage, platform, deadline")
    .eq("id", agreement.collaboration_id)
    .maybeSingle();
  if (!collab || (collab.brand_id !== viewerId && collab.creator_id !== viewerId)) return null;

  const [profilesById, { data: campaign }] = await Promise.all([
    getPublicProfilesByIds([collab.brand_id, collab.creator_id]),
    collab.campaign_id ? supabase.from("campaigns").select("title, description, start_date").eq("id", collab.campaign_id).maybeSingle() : Promise.resolve({ data: null }),
  ]);

  const brand = profilesById.get(collab.brand_id);
  const creator = profilesById.get(collab.creator_id);

  return {
    id: agreement.id,
    collaborationId: collab.id,
    brandId: collab.brand_id,
    creatorId: collab.creator_id,
    brandName: brand?.business_name || brand?.full_name || "A brand",
    creatorName: creator?.full_name || creator?.username || "Creator",
    campaignTitle: campaign?.title ?? null,
    campaignDescription: campaign?.description ?? null,
    platform: collab.platform,
    amount: Number(agreement.amount),
    status: agreement.status,
    displayStatus: deriveDisplayStatus(agreement.status, agreement.signed_brand_at, agreement.signed_creator_at, collab.stage),
    deliverablesText: agreement.deliverables_text,
    paymentTerms: agreement.payment_terms,
    usageRights: agreement.usage_rights,
    signedBrandAt: agreement.signed_brand_at,
    signedCreatorAt: agreement.signed_creator_at,
    createdAt: agreement.created_at,
    startDate: campaign?.start_date ?? null,
    deadline: collab.deadline,
  };
}
