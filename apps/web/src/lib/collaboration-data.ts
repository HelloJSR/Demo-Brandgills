import { createClient } from "@/lib/supabase/server";
import { parseAttachments, type DeliverableAttachment } from "@/lib/deliverables";
import { createAdminClient } from "@/lib/supabase/admin";
import { verifiedBrandIds } from "@/lib/verification";
import type { CollabStage } from "@brandgills/shared";

export interface CollabDetail {
  id: string;
  brand_id: string;
  creator_id: string;
  stage: CollabStage;
  amount: number | null;
  deadline: string | null;
  platform: string | null;
  created_at: string;
  /** The campaign this collaboration came from (none for direct offers). */
  campaign: { id: string; title: string } | null;
  brand: { id: string; full_name: string | null; business_name: string | null; username: string | null } | null;
  creator: { id: string; full_name: string | null; username: string | null; country: string | null } | null;
  agreement: {
    id: string;
    amount: number;
    status: string;
    deliverables_text: string | null;
    payment_terms: string | null;
    usage_rights: string | null;
    sent_at: string | null;
    signed_brand_at: string | null;
    signed_creator_at: string | null;
  } | null;
  deliverables: {
    id: string;
    type: string;
    status: string;
    submission_url: string | null;
    feedback: string | null;
    /** The creator's note to the brand (migration 0039). */
    creator_notes: string | null;
    attachments: DeliverableAttachment[];
    created_at: string;
    updated_at: string;
  }[];
  messages: { id: string; sender_id: string; body: string | null; type: string; created_at: string }[];
  reviews: { reviewer_id: string; rating: number; comment: string | null }[];
}

// Deliverables with the creator's notes and files; falls back to the older
// columns until migration 0039 has run.
async function getDeliverables(supabase: Awaited<ReturnType<typeof createClient>>, collaborationId: string) {
  const full = await supabase
    .from("deliverables")
    .select("id, type, status, submission_url, feedback, creator_notes, attachments, created_at, updated_at")
    .eq("collaboration_id", collaborationId)
    .order("created_at", { ascending: false });
  if (!full.error) return { data: (full.data ?? []).map((d) => ({ ...d, attachments: parseAttachments(d.attachments) })) };
  const basic = await supabase
    .from("deliverables")
    .select("id, type, status, submission_url, feedback, created_at, updated_at")
    .eq("collaboration_id", collaborationId)
    .order("created_at", { ascending: false });
  return { data: (basic.data ?? []).map((d) => ({ ...d, creator_notes: null, attachments: [] as DeliverableAttachment[] })) };
}

export async function getCollaborationDetail(id: string, viewerId: string): Promise<CollabDetail | null> {
  const supabase = await createClient();
  // profiles RLS only allows reading your own row — the other party's name
  // has to come from the admin client, deliberately scoped to non-financial
  // columns only (never wallet_balance/credits) so this never leaks money
  // data, unlike a broader "profiles are publicly readable" policy would.
  const admin = createAdminClient();

  const { data: collab } = await supabase.from("collaborations").select("*").eq("id", id).maybeSingle();
  if (!collab || (collab.brand_id !== viewerId && collab.creator_id !== viewerId)) return null;

  const [{ data: brand }, { data: creator }, { data: agreement }, { data: deliverables }, { data: thread }, { data: reviews }, { data: campaign }] =
    await Promise.all([
      admin.from("profiles").select("id, full_name, business_name, username").eq("id", collab.brand_id).single(),
      admin.from("profiles").select("id, full_name, username, country").eq("id", collab.creator_id).single(),
      supabase
        .from("agreements")
        .select("id, amount, status, deliverables_text, payment_terms, usage_rights, sent_at, signed_brand_at, signed_creator_at")
        .eq("collaboration_id", id)
        .maybeSingle(),
      getDeliverables(supabase, id),
      supabase.from("chat_threads").select("id").eq("collaboration_id", id).maybeSingle(),
      supabase.from("reviews").select("reviewer_id, rating, comment").eq("collaboration_id", id),
      // Title only, so the admin client is fine (the creator may no longer see a closed campaign in lists).
      collab.campaign_id
        ? admin.from("campaigns").select("id, title").eq("id", collab.campaign_id).maybeSingle()
        : Promise.resolve({ data: null as { id: string; title: string } | null }),
    ]);

  let messages: CollabDetail["messages"] = [];
  if (thread) {
    const { data } = await supabase
      .from("chat_messages")
      .select("id, sender_id, body, type, created_at")
      .eq("thread_id", thread.id)
      .order("created_at", { ascending: true });
    messages = data ?? [];
  }

  return {
    ...collab,
    campaign: campaign ? { id: campaign.id, title: campaign.title } : null,
    brand: brand ?? null,
    creator: creator ?? null,
    agreement: agreement ?? null,
    deliverables: deliverables ?? [],
    messages,
    reviews: reviews ?? [],
  };
}

/** Public-safe fields for "the other party" in a list of collaborations — never wallet_balance/credits.
 *  avatarUrl comes from whichever role-specific table the id actually belongs to (creator_profiles.avatar_url
 *  for creators, brand_profiles.logo_url for brands) since profiles itself has no image column of its own. */
export async function getPublicProfilesByIds(ids: string[]): Promise<
  Map<
    string,
    {
      id: string;
      full_name: string | null;
      business_name: string | null;
      username: string | null;
      category: string | null;
      avatarUrl: string | null;
      /** Blue tick: a creator an admin verified, or a brand whose verification documents an admin approved. */
      verified: boolean;
    }
  >
> {
  if (ids.length === 0) return new Map();
  const admin = createAdminClient();
  const [{ data }, { data: creatorAvatars }, { data: brandAvatars }] = await Promise.all([
    admin.from("profiles").select("id, full_name, business_name, username, category, account_type, status, country").in("id", ids),
    admin.from("creator_profiles").select("profile_id, avatar_url, verified").in("profile_id", ids),
    admin.from("brand_profiles").select("profile_id, logo_url").in("profile_id", ids),
  ]);
  const creatorAvatarById = new Map((creatorAvatars ?? []).map((c) => [c.profile_id, c.avatar_url]));
  const brandAvatarById = new Map((brandAvatars ?? []).map((b) => [b.profile_id, b.logo_url]));
  const verifiedCreators = new Set((creatorAvatars ?? []).filter((c) => c.verified).map((c) => c.profile_id));
  const verifiedBrands = await verifiedBrandIds(
    (data ?? []).filter((p) => p.account_type === "brand" && p.status === "active").map((p) => ({ id: p.id, country: p.country })),
  );
  return new Map(
    (data ?? []).map((p) => [
      p.id,
      {
        id: p.id,
        full_name: p.full_name,
        business_name: p.business_name,
        username: p.username,
        category: p.category,
        avatarUrl: creatorAvatarById.get(p.id) ?? brandAvatarById.get(p.id) ?? null,
        verified: p.account_type === "creator" ? verifiedCreators.has(p.id) : verifiedBrands.has(p.id),
      },
    ]),
  );
}

/** Looks up a creator by username for the "invite a creator" flow — bypasses
    RLS deliberately (a brand doesn't yet have any relationship with this
    creator to be granted read access through), scoped to only what's needed
    to identify them. */
/** The creator an offer opened from their card goes to. Only a public creator can be reached this way. */
export async function findPublicCreatorById(id: string): Promise<{ id: string; username: string | null } | null> {
  const admin = createAdminClient();
  const [{ data: person }, { data: creator }] = await Promise.all([
    admin.from("profiles").select("id, username").eq("id", id).eq("account_type", "creator").maybeSingle(),
    admin.from("creator_profiles").select("is_public").eq("profile_id", id).maybeSingle(),
  ]);
  return person && creator?.is_public ? { id: person.id, username: person.username } : null;
}

export async function findCreatorByUsername(username: string): Promise<{ id: string; username: string | null } | null> {
  const admin = createAdminClient();
  const { data } = await admin
    .from("profiles")
    .select("id, username, account_type")
    .eq("username", username)
    .eq("account_type", "creator")
    .maybeSingle();
  return data ? { id: data.id, username: data.username } : null;
}
