import { createClient } from "@/lib/supabase/server";
import { getPublicProfilesByIds } from "@/lib/collaboration-data";
import { getAppliedCampaigns } from "@/lib/applied-campaigns-data";
import { COLLAB_STAGE_LABEL, type CollabStage } from "@brandgills/shared";

// One list for the creator's "My Collaborations": brand invitations,
// applications still waiting on a brand, active deals, completed and
// declined — from both campaign applications and collaborations. An
// application that turned into a collaboration shows once (as the
// collaboration).

export type MyCollabGroup = "invites" | "applied" | "active" | "completed" | "declined";

export interface MyCollabItem {
  key: string;
  group: MyCollabGroup;
  title: string;
  brandName: string;
  brandAvatarUrl: string | null;
  /** BrandGills-approved brand account. */
  brandVerified: boolean;
  coverUrl: string | null;
  platform: string | null;
  /** The brief's niche, when it came from a campaign. */
  category: string | null;
  /** The brief's location, when it came from a campaign. */
  location: string | null;
  /** From the campaign brief, when there is one. */
  description: string | null;
  campaignType: string | null;
  platforms: string[];
  deliverables: string[];
  /** Stored INR. */
  amount: number | null;
  amountLabel: string;
  statusLabel: string;
  /** ISO — when it started (invite / application). */
  date: string;
  deadline: string | null;
  href: string;
  cta: string;
}

const COMPLETED = new Set<CollabStage>(["payment", "completion", "rating"]);
const CLOSED = new Set<CollabStage>(["declined", "cancelled"]);

function collabGroup(stage: CollabStage): MyCollabGroup {
  if (stage === "invitation") return "invites";
  if (CLOSED.has(stage)) return "declined";
  if (COMPLETED.has(stage)) return "completed";
  return "active";
}

const CTA: Record<MyCollabGroup, string> = {
  invites: "Respond",
  applied: "View brief",
  active: "Open",
  completed: "View",
  declined: "View",
};

export async function getMyCollaborations(creatorId: string): Promise<MyCollabItem[]> {
  const supabase = await createClient();
  const [{ data: collabs }, applications] = await Promise.all([
    supabase
      .from("collaborations")
      .select("id, brand_id, campaign_id, stage, amount, deadline, platform, created_at")
      .eq("creator_id", creatorId)
      .order("created_at", { ascending: false }),
    getAppliedCampaigns(creatorId),
  ]);
  const rows = collabs ?? [];

  const campaignIds = Array.from(new Set(rows.map((r) => r.campaign_id).filter((id): id is string => !!id)));
  const [brandById, { data: campaignRows }] = await Promise.all([
    getPublicProfilesByIds(Array.from(new Set(rows.map((r) => r.brand_id)))),
    campaignIds.length
      ? supabase.from("campaigns").select("id, title, cover_url, category, location, description, campaign_type, platforms, deliverables").in("id", campaignIds)
      : Promise.resolve({
          data: [] as {
            id: string;
            title: string;
            cover_url: string | null;
            category: string | null;
            location: string | null;
            description: string | null;
            campaign_type: string | null;
            platforms: string[] | null;
            deliverables: string[] | null;
          }[],
        }),
  ]);
  const campaignById = new Map((campaignRows ?? []).map((c) => [c.id, c]));

  const items: MyCollabItem[] = rows.map((c) => {
    const brand = brandById.get(c.brand_id);
    const campaign = c.campaign_id ? campaignById.get(c.campaign_id) : undefined;
    const group = collabGroup(c.stage as CollabStage);
    return {
      key: `c-${c.id}`,
      group,
      title: campaign?.title ?? "Direct collaboration",
      brandName: brand?.business_name || brand?.full_name || "A brand",
      brandAvatarUrl: brand?.avatarUrl ?? null,
      brandVerified: !!brand?.verified,
      coverUrl: campaign?.cover_url ?? null,
      platform: c.platform,
      category: campaign?.category ?? null,
      location: campaign?.location ?? null,
      description: campaign?.description ?? null,
      campaignType: campaign?.campaign_type ?? null,
      platforms: campaign?.platforms?.length ? campaign.platforms : c.platform ? [c.platform] : [],
      deliverables: campaign?.deliverables ?? [],
      amount: c.amount,
      amountLabel: group === "invites" ? "Offer" : "Deal value",
      statusLabel: group === "invites" ? "New invite" : (COLLAB_STAGE_LABEL[c.stage as CollabStage] ?? c.stage),
      date: c.created_at,
      deadline: c.deadline,
      href: `/creator/collaborations/${c.id}`,
      cta: CTA[group],
    };
  });

  // Applications that haven't become a collaboration (yet).
  for (const a of applications) {
    if (a.collaborationId) continue;
    const group: MyCollabGroup = a.displayStatus === "rejected" ? "declined" : a.displayStatus === "pending" ? "applied" : "active";
    const perCreator = a.campaign.budget ? Math.round(Number(a.campaign.budget) / Math.max(1, a.campaign.creator_slots)) : null;
    items.push({
      key: `a-${a.applicationId}`,
      group,
      title: a.campaign.title,
      brandName: a.brandName,
      brandAvatarUrl: a.brandLogoUrl,
      brandVerified: a.brandVerified,
      coverUrl: a.campaign.cover_url,
      platform: a.campaign.platforms?.[0] ?? null,
      category: a.campaign.category ?? null,
      location: a.campaign.location ?? null,
      description: a.campaign.description,
      campaignType: a.campaign.campaign_type,
      platforms: a.campaign.platforms ?? [],
      deliverables: a.campaign.deliverables ?? [],
      amount: a.quote ?? perCreator,
      amountLabel: a.quote ? "Your quote" : "Payout",
      statusLabel: group === "declined" ? "Not selected" : a.status === "under_review" ? "Under review" : "Applied",
      date: a.appliedAt,
      deadline: a.campaign.application_deadline,
      href: `/creator/campaigns/${a.campaign.id}`,
      cta: CTA[group],
    });
  }

  return items.sort((x, y) => (x.date < y.date ? 1 : -1));
}
