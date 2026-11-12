import { createClient } from "@/lib/supabase/server";
import { getPartyLegalDetails, type PartyLegalDetails } from "@/lib/legal-details";
import { getPublicProfilesByIds } from "@/lib/collaboration-data";
import { contractIdFor } from "@/lib/format";
import { loadAgreementLayout } from "@/lib/agreement-layout";
import type { AgreementTemplate } from "@brandgills/shared";
import { hideContacts, hideLayoutContacts } from "@/lib/agreement-template";

export type AgreementDisplayStatus = "draft" | "awaiting_signature" | "active" | "completed" | "rejected" | "cancelled";

export interface AgreementRow {
  id: string;
  contractId: string;
  collaborationId: string;
  otherPartyId: string;
  otherPartyName: string;
  otherPartyAvatarUrl: string | null;
  otherPartyCategory: string | null;
  campaignTitle: string | null;
  platform: string | null;
  deliverablesText: string | null;
  paymentTerms: string | null;
  usageRights: string | null;
  deadline: string | null;
  amount: number;
  status: string;
  displayStatus: AgreementDisplayStatus;
  signedBrandAt: string | null;
  signedCreatorAt: string | null;
  createdAt: string;
}

function deriveDisplayStatus(status: string, signedBrandAt: string | null, signedCreatorAt: string | null, collabStage: string): AgreementDisplayStatus {
  if (status === "rejected") return "rejected";
  if (status === "cancelled" || status === "expired" || collabStage === "declined" || collabStage === "cancelled") return "cancelled";
  if (collabStage === "completion" || collabStage === "rating") return "completed";
  if (signedBrandAt && signedCreatorAt) return "active";
  if (signedBrandAt || signedCreatorAt) return "awaiting_signature";
  // Sent (via the chat "Send Agreement" flow) but not yet signed by either
  // side — reads as "awaiting signature" rather than a bare, unreviewed
  // "draft" once the brand has actually dispatched it.
  if (status === "pending_review" || status === "pending_signature") return "awaiting_signature";
  return "draft";
}

/** Sidebar nav badge — agreements still waiting on the viewer's own signature.
 *  A creator never counts (or sees) an agreement the brand hasn't sent yet —
 *  a still-editable draft isn't theirs to act on. */
export async function getPendingSignatureCount(viewerId: string, viewerRole: "creator" | "brand"): Promise<number> {
  const supabase = await createClient();
  const isBrand = viewerRole === "brand";
  // One round-trip (sidebar badge on every page): filter through the join.
  let query = supabase
    .from("agreements")
    .select("id, status, sent_at, signed_brand_at, signed_creator_at, collaborations!inner(brand_id, creator_id)")
    .eq(isBrand ? "collaborations.brand_id" : "collaborations.creator_id", viewerId)
    .not("status", "in", "(cancelled,expired)");
  if (!isBrand) query = query.not("sent_at", "is", null);
  const { data: agreements } = await query;
  return (agreements ?? []).filter((a) => (isBrand ? !a.signed_brand_at : !a.signed_creator_at)).length;
}

export async function getAgreements(viewerId: string, viewerRole: "creator" | "brand"): Promise<AgreementRow[]> {
  const supabase = await createClient();
  const isBrand = viewerRole === "brand";

  const { data: collabs } = await supabase
    .from("collaborations")
    .select("id, campaign_id, brand_id, creator_id, stage, platform, deadline")
    .eq(isBrand ? "brand_id" : "creator_id", viewerId)
    .limit(300);
  const collabRows = collabs ?? [];
  if (!collabRows.length) return [];

  const collabById = new Map(collabRows.map((c) => [c.id, c]));
  // A creator only ever sees an agreement once the brand has actually sent
  // it (via "Send Agreement" in chat) — a draft still being edited isn't
  // theirs to see yet, even though the row already exists the moment the
  // collaboration is created.
  let agreementsQuery = supabase
    .from("agreements")
    .select("id, collaboration_id, amount, status, sent_at, signed_brand_at, signed_creator_at, created_at, deliverables_text, payment_terms, usage_rights")
    .in("collaboration_id", collabRows.map((c) => c.id))
    .order("created_at", { ascending: false });
  if (!isBrand) agreementsQuery = agreementsQuery.not("sent_at", "is", null);

  const [{ data: agreements }, otherPartyById, { data: campaignRows }] = await Promise.all([
    agreementsQuery,
    getPublicProfilesByIds(Array.from(new Set(collabRows.map((c) => (isBrand ? c.creator_id : c.brand_id))))),
    (async () => {
      const campaignIds = collabRows.map((c) => c.campaign_id).filter((id): id is string => !!id);
      if (!campaignIds.length) return { data: [] as { id: string; title: string }[] };
      return supabase.from("campaigns").select("id, title").in("id", campaignIds);
    })(),
  ]);

  const campaignTitleById = new Map((campaignRows ?? []).map((c) => [c.id, c.title]));

  return (agreements ?? []).map((a) => {
    const collab = collabById.get(a.collaboration_id)!;
    const otherPartyId = isBrand ? collab.creator_id : collab.brand_id;
    const otherParty = otherPartyById.get(otherPartyId);
    return {
      id: a.id,
      contractId: contractIdFor(a.collaboration_id, a.created_at),
      collaborationId: a.collaboration_id,
      otherPartyId,
      otherPartyName: otherParty?.business_name || otherParty?.full_name || (isBrand ? "Creator" : "A brand"),
      otherPartyAvatarUrl: otherParty?.avatarUrl ?? null,
      otherPartyCategory: otherParty?.category ?? null,
      campaignTitle: collab.campaign_id ? campaignTitleById.get(collab.campaign_id) ?? null : null,
      platform: collab.platform,
      deliverablesText: hideContacts(a.deliverables_text),
      paymentTerms: hideContacts(a.payment_terms),
      usageRights: hideContacts(a.usage_rights),
      deadline: collab.deadline,
      amount: Number(a.amount),
      status: a.status,
      displayStatus: deriveDisplayStatus(a.status, a.signed_brand_at, a.signed_creator_at, collab.stage),
      signedBrandAt: a.signed_brand_at,
      signedCreatorAt: a.signed_creator_at,
      createdAt: a.created_at,
    };
  });
}

/** One sent snapshot of the terms (migration 0043). */
export interface AgreementVersion {
  version: number;
  amount: number;
  scopeOfWork: string | null;
  deliverablesText: string | null;
  paymentTerms: string | null;
  usageRights: string | null;
  additionalTerms: string | null;
  createdAt: string;
}

export interface AgreementDetail {
  id: string;
  contractId: string;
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
  /** Editable opening paragraph — null until the brand has customized it,
   *  in which case getAgreementDetail computes the same auto-generated
   *  sentence it always used to show. */
  scopeOfWork: string | null;
  deliverablesText: string | null;
  paymentTerms: string | null;
  usageRights: string | null;
  /** The brand's own added clauses on top of the fixed scope + platform
   *  terms — set via the chat "Send Agreement" flow. */
  additionalTerms: string | null;
  sentAt: string | null;
  signedBrandAt: string | null;
  signedCreatorAt: string | null;
  /** Signed URLs (10 min) into the private agreement-signatures bucket —
   *  null until that party has actually signed. */
  signatureBrandUrl: string | null;
  signatureCreatorUrl: string | null;
  rejectedAt: string | null;
  rejectedBy: string | null;
  rejectionReason: string | null;
  createdAt: string;
  startDate: string | null;
  deadline: string | null;
  /** When the terms were changed via an accepted chat offer, most recent last — kept
      out of the `agreements` row itself since the offer message is already the record. */
  termsUpdatedAt: string[];
  versions: AgreementVersion[];
  legal: PartyLegalDetails;
  /** Admin → Agreement Templates: the sections, heading and footer of this agreement. */
  layout: AgreementTemplate;
}

export async function getAgreementDetail(agreementId: string, viewerId: string): Promise<AgreementDetail | null> {
  const supabase = await createClient();

  const { data: agreement } = await supabase
    .from("agreements")
    .select(
      "id, collaboration_id, amount, status, scope_of_work, deliverables_text, payment_terms, usage_rights, additional_terms, sent_at, signed_brand_at, signed_creator_at, signature_brand_url, signature_creator_url, rejected_at, rejected_by, rejection_reason, created_at",
    )
    .eq("id", agreementId)
    .maybeSingle();
  if (!agreement) return null;

  const [signatureBrandSigned, signatureCreatorSigned] = await Promise.all([
    agreement.signature_brand_url ? supabase.storage.from("agreement-signatures").createSignedUrl(agreement.signature_brand_url, 600) : Promise.resolve({ data: null }),
    agreement.signature_creator_url ? supabase.storage.from("agreement-signatures").createSignedUrl(agreement.signature_creator_url, 600) : Promise.resolve({ data: null }),
  ]);
  const signatureBrandUrl = signatureBrandSigned.data?.signedUrl ?? null;
  const signatureCreatorUrl = signatureCreatorSigned.data?.signedUrl ?? null;

  const { data: collab } = await supabase
    .from("collaborations")
    .select("id, campaign_id, brand_id, creator_id, stage, platform, deadline")
    .eq("id", agreement.collaboration_id)
    .maybeSingle();
  if (!collab || (collab.brand_id !== viewerId && collab.creator_id !== viewerId)) return null;
  // Same rule as the list: a creator can't reach a still-unsent draft even
  // via a direct link — only the brand can see/edit it before sending.
  if (collab.creator_id === viewerId && !agreement.sent_at) return null;

  const [profilesById, { data: campaign }, legal] = await Promise.all([
    getPublicProfilesByIds([collab.brand_id, collab.creator_id]),
    collab.campaign_id ? supabase.from("campaigns").select("title, description, start_date, campaign_type").eq("id", collab.campaign_id).maybeSingle() : Promise.resolve({ data: null }),
    getPartyLegalDetails(collab.brand_id, collab.creator_id),
  ]);

  const brand = profilesById.get(collab.brand_id);
  const creator = profilesById.get(collab.creator_id);

  const { data: thread } = await supabase.from("chat_threads").select("id").eq("collaboration_id", collab.id).maybeSingle();
  let termsUpdatedAt: string[] = [];
  if (thread) {
    const { data: acceptedOffers } = await supabase
      .from("chat_messages")
      .select("created_at")
      .eq("thread_id", thread.id)
      .eq("type", "offer")
      .eq("offer->>status", "accepted")
      .order("created_at", { ascending: true });
    termsUpdatedAt = (acceptedOffers ?? []).map((m) => m.created_at);
  }

  // Missing table (migration 0043 not run yet) just means no history.
  const { data: versionRows } = await supabase
    .from("agreement_versions")
    .select("version, amount, scope_of_work, deliverables_text, payment_terms, usage_rights, additional_terms, created_at")
    .eq("agreement_id", agreement.id)
    .order("version", { ascending: true });
  const versions: AgreementVersion[] = (versionRows ?? []).map((v) => ({
    version: v.version,
    amount: Number(v.amount),
    scopeOfWork: hideContacts(v.scope_of_work),
    deliverablesText: hideContacts(v.deliverables_text),
    paymentTerms: hideContacts(v.payment_terms),
    usageRights: hideContacts(v.usage_rights),
    additionalTerms: hideContacts(v.additional_terms),
    createdAt: v.created_at,
  }));

  const brandName = brand?.business_name || brand?.full_name || "A brand";
  const creatorName = creator?.full_name || creator?.username || "Creator";
  const layout = await loadAgreementLayout(supabase, agreement, { campaign_id: collab.campaign_id, campaignType: campaign?.campaign_type });
  const fallbackScopeOfWork = `This agreement is entered into between ${brandName} ("Brand") and ${creatorName} ("Creator") for the creation and publication of sponsored content${campaign?.title ? ` for the ${campaign.title} campaign` : ""}${collab.platform ? ` on ${collab.platform}` : ""}.`;

  return {
    id: agreement.id,
    contractId: contractIdFor(collab.id, agreement.created_at),
    collaborationId: collab.id,
    brandId: collab.brand_id,
    creatorId: collab.creator_id,
    brandName,
    creatorName,
    campaignTitle: campaign?.title ?? null,
    campaignDescription: campaign?.description ?? null,
    platform: collab.platform,
    amount: Number(agreement.amount),
    status: agreement.status,
    displayStatus: deriveDisplayStatus(agreement.status, agreement.signed_brand_at, agreement.signed_creator_at, collab.stage),
    scopeOfWork: hideContacts(agreement.scope_of_work) || fallbackScopeOfWork,
    deliverablesText: hideContacts(agreement.deliverables_text),
    paymentTerms: hideContacts(agreement.payment_terms),
    usageRights: hideContacts(agreement.usage_rights),
    additionalTerms: hideContacts(agreement.additional_terms),
    sentAt: agreement.sent_at,
    signedBrandAt: agreement.signed_brand_at,
    signedCreatorAt: agreement.signed_creator_at,
    signatureBrandUrl,
    signatureCreatorUrl,
    rejectedAt: agreement.rejected_at,
    rejectedBy: agreement.rejected_by,
    rejectionReason: agreement.rejection_reason,
    createdAt: agreement.created_at,
    startDate: campaign?.start_date ?? null,
    deadline: collab.deadline,
    termsUpdatedAt,
    versions,
    legal,
    layout: hideLayoutContacts(layout),
  };
}
