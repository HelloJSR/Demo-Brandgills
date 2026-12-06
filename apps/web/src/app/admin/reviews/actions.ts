"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/auth/require-role";
import { logAdminAction } from "@/lib/admin/audit";
import type { AdminActionState } from "@/components/admin/ActionForm";
import { createAdminClient } from "@/lib/supabase/admin";
import type { FeaturedKind } from "@/lib/featured";

// Removes an abusive/fake review (§4.15 "Administrator — monitor ratings").
// The review's content is kept in the audit log so the removal is traceable.
export async function removeReview(reviewId: string, _prev: AdminActionState, formData: FormData): Promise<AdminActionState> {
  const admin = await requireRole("admin");
  const reason = String(formData.get("reason") ?? "").trim();
  if (!reason) return { error: "Add a reason for removing this review." };

  const supabase = await createClient();
  const { data: review } = await supabase.from("reviews").select("id, reviewer_id, reviewee_id, rating, comment, created_at").eq("id", reviewId).single();
  if (!review) return { error: "Review not found." };

  const { error } = await supabase.from("reviews").delete().eq("id", reviewId);
  if (error) return { error: error.message };

  await logAdminAction(admin.id, "review.remove", { targetUserId: review.reviewee_id, entityType: "review", entityId: reviewId, notes: reason, metadata: { review } });
  revalidatePath("/admin/reviews");
  return { success: "Review removed." };
}

export async function setFeatured(creatorId: string, featured: boolean, _prev: AdminActionState, _formData: FormData): Promise<AdminActionState> {
  const admin = await requireRole("admin");
  const supabase = await createClient();
  const { error } = await supabase.from("creator_profiles").update({ featured }).eq("profile_id", creatorId);
  if (error) return { error: error.message };
  await logAdminAction(admin.id, featured ? "creator.feature" : "creator.unfeature", { targetUserId: creatorId, entityType: "creator_profile", entityId: creatorId });
  revalidatePath("/admin/reviews");
  revalidatePath(`/admin/users/${creatorId}`);
  return { success: featured ? "Featured." : "Removed from featured." };
}

/** The admin's position from a form: 1–999, null when blank; NaN when not valid. */
function positionFrom(formData: FormData): number | null {
  const raw = String(formData.get("position") ?? "").trim();
  if (raw === "") return null;
  const n = Number(raw);
  return Number.isInteger(n) && n >= 1 && n <= 999 ? n : NaN;
}

// Features a creator or a brand (or stops featuring them), and sets where they
// show among the featured: position 1 first (lib/featured.ts). The position is
// only changed when the form sends one, so a plain Feature keeps the old one.
// featuredArg null = read the form's "featured" tick box.
// Brands need migration 0112.
export async function setFeaturedPlacement(profileId: string, kind: FeaturedKind, featuredArg: boolean | null, _prev: AdminActionState, formData: FormData): Promise<AdminActionState> {
  const admin = await requireRole("admin");
  // null: the form's own "featured" tick box decides (Visibility & badges).
  const featured = featuredArg ?? formData.get("featured") === "on";
  const hasPosition = formData.has("position");
  const position = hasPosition ? positionFrom(formData) : null;
  if (Number.isNaN(position)) return { error: "Position has to be a whole number from 1 to 999, or empty." };
  const update: Record<string, unknown> = { featured };
  if (!featured) update.featured_rank = null;
  else if (hasPosition) update.featured_rank = position;

  const db = createAdminClient();
  const table = kind === "creator" ? "creator_profiles" : "brand_profiles";
  let { data: changed, error } = await db.from(table).update(update).eq("profile_id", profileId).select("profile_id");
  if (error && /featured/.test(error.message)) {
    if (kind === "brand") return { error: "Featured brands need migration 0112_featured_brands_and_order.sql." };
    // Before migration 0112 creators can still be featured, just without a position.
    delete update.featured_rank;
    ({ data: changed, error } = await db.from(table).update(update).eq("profile_id", profileId).select("profile_id"));
  }
  if (error) return { error: error.message };
  if (!changed?.length) {
    if (kind === "creator") return { error: "This creator has no profile yet." };
    // A brand that never opened its profile: start one with just this.
    const { error: insertError } = await db.from("brand_profiles").insert({ profile_id: profileId, ...update });
    if (insertError) return { error: insertError.message };
  }
  await logAdminAction(admin.id, featured ? `${kind}.feature` : `${kind}.unfeature`, { targetUserId: profileId, entityType: table, entityId: profileId, metadata: update });
  revalidatePath("/admin/reviews");
  revalidatePath("/admin/users", "layout");
  revalidatePath("/brand/discovery");
  revalidatePath("/creator/campaigns");
  return { success: featured ? (hasPosition && position ? `Featured at position ${position}.` : "Featured.") : "Removed from featured." };
}
