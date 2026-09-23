"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/auth/require-role";
import { logAdminAction } from "@/lib/admin/audit";
import type { AdminActionState } from "@/components/admin/ActionForm";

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
