import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

// `publicRead`: the public media kit (/kit/<username>) is viewed signed-out,
// so it reads with the service role — callers only pass it for a creator
// whose profile is public.
const clientFor = async (publicRead: boolean) => (publicRead ? createAdminClient() : await createClient());
import { getPublicProfilesByIds } from "@/lib/collaboration-data";

export interface ReviewWithReviewer {
  rating: number;
  comment: string | null;
  created_at: string;
  reviewerName: string;
  reviewerAvatarUrl: string | null;
}

export async function getReviewsWithReviewers(creatorId: string, publicRead = false): Promise<ReviewWithReviewer[]> {
  const supabase = await clientFor(publicRead);
  const { data: reviews } = await supabase
    .from("reviews")
    .select("rating, comment, created_at, reviewer_id")
    .eq("reviewee_id", creatorId)
    .order("created_at", { ascending: false });
  if (!reviews || reviews.length === 0) return [];

  const reviewerIds = Array.from(new Set(reviews.map((r) => r.reviewer_id)));
  const reviewerById = await getPublicProfilesByIds(reviewerIds);

  return reviews.map((r) => {
    const reviewer = reviewerById.get(r.reviewer_id);
    return {
      rating: Number(r.rating),
      comment: r.comment,
      created_at: r.created_at,
      reviewerName: reviewer?.business_name || reviewer?.full_name || "Brand",
      reviewerAvatarUrl: reviewer?.avatarUrl ?? null,
    };
  });
}

/** Share of completed deliverables submitted on or before their due date.
    There's no dedicated "submitted at" timestamp in the schema, so this uses
    `updated_at` on approved deliverables as a best-effort completion time —
    only deliverables that have reached a final "approved" state and have a
    due date are counted, so the rate never rests on an in-flight guess. */
export async function getOnTimePostingRate(creatorId: string, publicRead = false): Promise<{ pct: number | null; total: number }> {
  const supabase = await clientFor(publicRead);
  const { data: collabs } = await supabase.from("collaborations").select("id").eq("creator_id", creatorId);
  const collabIds = (collabs ?? []).map((c) => c.id);
  if (collabIds.length === 0) return { pct: null, total: 0 };

  const { data: deliverables } = await supabase
    .from("deliverables")
    .select("due_date, updated_at")
    .in("collaboration_id", collabIds)
    .eq("status", "approved")
    .not("due_date", "is", null);

  const rows = deliverables ?? [];
  if (rows.length === 0) return { pct: null, total: 0 };

  const onTime = rows.filter((d) => new Date(d.updated_at) <= new Date(`${d.due_date}T23:59:59`)).length;
  return { pct: Math.round((onTime / rows.length) * 1000) / 10, total: rows.length };
}
