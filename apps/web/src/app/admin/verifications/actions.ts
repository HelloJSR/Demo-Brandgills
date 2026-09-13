"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/auth/require-role";

export async function approveVerification(profileId: string) {
  await requireRole("admin");
  const supabase = await createClient();
  await supabase.from("creator_profiles").update({ verification_status: "verified", verified: true }).eq("profile_id", profileId);
  revalidatePath("/admin/verifications");
}

export async function rejectVerification(profileId: string) {
  await requireRole("admin");
  const supabase = await createClient();
  await supabase.from("creator_profiles").update({ verification_status: "rejected" }).eq("profile_id", profileId);
  revalidatePath("/admin/verifications");
}
