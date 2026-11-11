import { createClient } from "@/lib/supabase/server";
import { getPublicProfilesByIds } from "@/lib/collaboration-data";
import { COLLAB_STAGE_LABEL, type CollabStage } from "@brandgills/shared";

// The creator's "My Collaborations": only collaborations whose agreement
// both the brand and the creator have signed — active, completed, or
// cancelled after signing. Invitations and applications still being
// negotiated live in Find Collaborations, the chat and Agreements.

export type MyCollabGroup = "active" | "completed" | "cancelled";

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
  /** ISO — when the collaboration started. */
  date: string;
  deadline: string | null;
  href: string;
  cta: string;
  /** Cancelled only: who closed it and why, when we know ("Closed by you: …", "Cancelled by BrandGills: …", "Deadline passed"). */
  cancelReason: string | null;
}

const COMPLETED = new Set<CollabStage>(["payment", "completion", "rating"]);
const CLOSED = new Set<CollabStage>(["declined", "cancelled"]);

function collabGroup(stage: CollabStage): MyCollabGroup {
  if (CLOSED.has(stage)) return "cancelled";
  if (COMPLETED.has(stage)) return "completed";
  return "active";
}

const CTA: Record<MyCollabGroup, string> = {
  active: "Open",
  completed: "View",
  cancelled: "View",
};

type Db = Awaited<ReturnType<typeof createClient>>;

/** Why each cancelled collaboration closed: the creator's own note in the chat, or BrandGills' notice to the creator. */
async function cancelReasons(supabase: Db, creatorId: string, ids: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  if (!ids.length) return out;
  const [{ data: threads }, { data: notes }] = await Promise.all([
    supabase.from("chat_threads").select("id, collaboration_id").in("collaboration_id", ids),
    supabase
      .from("notifications")
      .select("title, sub, link_route")
      .eq("profile_id", creatorId)
      .ilike("title", "%cancelled%")
      .in(
        "link_route",
        ids.map((id) => `/creator/collaborations/${id}`),
      ),
  ]);
  for (const n of notes ?? []) {
    const id = String(n.link_route ?? "").split("/").pop();
    if (id && !out.has(id)) out.set(id, `Cancelled by BrandGills${n.sub ? `: ${n.sub}` : ""}`);
  }
  const collabByThread = new Map((threads ?? []).map((t) => [t.id, t.collaboration_id as string]));
  if (collabByThread.size) {
    const { data: msgs } = await supabase
      .from("chat_messages")
      .select("thread_id, body")
      .in("thread_id", Array.from(collabByThread.keys()))
      .eq("type", "system");
    for (const m of msgs ?? []) {
      const id = collabByThread.get(m.thread_id);
      const body = String(m.body ?? "");
      const mine = body.match(/^The creator closed this deal: "([\s\S]*?)"/)?.[1];
      const brands = body.match(/^The brand cancelled this collaboration: "([\s\S]*?)"/)?.[1];
      if (id && mine) out.set(id, `Cancelled by you: ${mine}`);
      else if (id && brands) out.set(id, `Cancelled by the brand: ${brands}`);
    }
  }
  return out;
}

export async function getMyCollaborations(creatorId: string): Promise<MyCollabItem[]> {
  const supabase = await createClient();
  const { data: collabs } = await supabase
    .from("collaborations")
    .select("id, brand_id, campaign_id, stage, amount, deadline, platform, created_at")
    .eq("creator_id", creatorId)
    .order("created_at", { ascending: false });
  const allRows = collabs ?? [];

  // Keep only collaborations whose agreement carries both signatures.
  const { data: agreements } = allRows.length
    ? await supabase
        .from("agreements")
        .select("collaboration_id, signed_brand_at, signed_creator_at")
        .in(
          "collaboration_id",
          allRows.map((r) => r.id),
        )
    : { data: [] as { collaboration_id: string; signed_brand_at: string | null; signed_creator_at: string | null }[] };
  const fullySigned = new Set((agreements ?? []).filter((a) => a.signed_brand_at && a.signed_creator_at).map((a) => a.collaboration_id));
  const rows = allRows.filter((r) => fullySigned.has(r.id));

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
  const reasonById = await cancelReasons(
    supabase,
    creatorId,
    rows.filter((r) => CLOSED.has(r.stage as CollabStage)).map((r) => r.id),
  );
  const today = new Date().toISOString().slice(0, 10);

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
      amountLabel: "Deal value",
      statusLabel: COLLAB_STAGE_LABEL[c.stage as CollabStage] ?? c.stage,
      date: c.created_at,
      deadline: c.deadline,
      href: `/creator/collaborations/${c.id}`,
      cta: CTA[group],
      cancelReason:
        group === "cancelled"
          ? (reasonById.get(c.id) ?? (c.stage === "declined" ? "Declined" : c.deadline && c.deadline.slice(0, 10) < today ? "Deadline passed" : null))
          : null,
    };
  });

  return items.sort((x, y) => (x.date < y.date ? 1 : -1));
}
