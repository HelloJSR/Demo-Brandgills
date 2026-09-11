import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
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
  brand: { id: string; full_name: string | null; business_name: string | null; username: string | null } | null;
  creator: { id: string; full_name: string | null; username: string | null; country: string | null } | null;
  agreement: {
    id: string;
    amount: number;
    status: string;
    deliverables_text: string | null;
    payment_terms: string | null;
    usage_rights: string | null;
    signed_brand_at: string | null;
    signed_creator_at: string | null;
  } | null;
  deliverables: {
    id: string;
    type: string;
    status: string;
    submission_url: string | null;
    feedback: string | null;
    created_at: string;
  }[];
  messages: { id: string; sender_id: string; body: string | null; created_at: string }[];
  reviews: { reviewer_id: string; rating: number; comment: string | null }[];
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

  const [{ data: brand }, { data: creator }, { data: agreement }, { data: deliverables }, { data: thread }, { data: reviews }] =
    await Promise.all([
      admin.from("profiles").select("id, full_name, business_name, username").eq("id", collab.brand_id).single(),
      admin.from("profiles").select("id, full_name, username, country").eq("id", collab.creator_id).single(),
      supabase
        .from("agreements")
        .select("id, amount, status, deliverables_text, payment_terms, usage_rights, signed_brand_at, signed_creator_at")
        .eq("collaboration_id", id)
        .maybeSingle(),
      supabase
        .from("deliverables")
        .select("id, type, status, submission_url, feedback, created_at")
        .eq("collaboration_id", id)
        .order("created_at", { ascending: false }),
      supabase.from("chat_threads").select("id").eq("collaboration_id", id).maybeSingle(),
      supabase.from("reviews").select("reviewer_id, rating, comment").eq("collaboration_id", id),
    ]);

  let messages: CollabDetail["messages"] = [];
  if (thread) {
    const { data } = await supabase
      .from("chat_messages")
      .select("id, sender_id, body, created_at")
      .eq("thread_id", thread.id)
      .order("created_at", { ascending: true });
    messages = data ?? [];
  }

  return {
    ...collab,
    brand: brand ?? null,
    creator: creator ?? null,
    agreement: agreement ?? null,
    deliverables: deliverables ?? [],
    messages,
    reviews: reviews ?? [],
  };
}

/** Public-safe fields for "the other party" in a list of collaborations — never wallet_balance/credits. */
export async function getPublicProfilesByIds(
  ids: string[],
): Promise<Map<string, { id: string; full_name: string | null; business_name: string | null; username: string | null; category: string | null }>> {
  if (ids.length === 0) return new Map();
  const admin = createAdminClient();
  const { data } = await admin.from("profiles").select("id, full_name, business_name, username, category").in("id", ids);
  return new Map((data ?? []).map((p) => [p.id, p]));
}

/** Looks up a creator by username for the "invite a creator" flow — bypasses
    RLS deliberately (a brand doesn't yet have any relationship with this
    creator to be granted read access through), scoped to only what's needed
    to identify them. */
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
