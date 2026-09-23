"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/auth/require-role";
import { logAdminAction } from "@/lib/admin/audit";
import { notifyUser } from "@/lib/admin/notify";

export async function approveVerification(profileId: string) {
  const admin = await requireRole("admin");
  const supabase = await createClient();
  const { error } = await supabase.from("creator_profiles").update({ verification_status: "verified", verified: true }).eq("profile_id", profileId);
  if (error) return;

  await logAdminAction(admin.id, "creator.verify", { targetUserId: profileId, entityType: "creator_profile", entityId: profileId });
  await notifyUser(profileId, {
    category: "account",
    title: "You're now a Verified Creator",
    sub: "Your license was approved — the Verified badge now shows on your profile.",
    link: "/creator/profile",
    emailSubject: "BrandGills: you're now a Verified Creator",
  });
  revalidatePath("/admin/verifications");
}

export async function rejectVerification(profileId: string, formData: FormData) {
  const admin = await requireRole("admin");
  const reason = String(formData.get("reason") ?? "").trim();
  const supabase = await createClient();
  const { error } = await supabase.from("creator_profiles").update({ verification_status: "rejected" }).eq("profile_id", profileId);
  if (error) return;

  await logAdminAction(admin.id, "creator.verification_rejected", { targetUserId: profileId, entityType: "creator_profile", entityId: profileId, notes: reason || null });
  await notifyUser(profileId, {
    category: "account",
    title: "Your verification wasn't approved",
    sub: reason || "Please check your license details and submit again.",
    link: "/creator/profile/edit",
    emailSubject: "BrandGills: verification not approved",
  });
  revalidatePath("/admin/verifications");
}
