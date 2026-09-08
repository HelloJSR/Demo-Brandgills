"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getCurrentProfile } from "@/lib/auth/require-role";

export type ActionState = { error?: string; success?: string } | undefined;

export async function updateCountry(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const profile = await getCurrentProfile();
  const supabase = await createClient();
  const country = String(formData.get("country") ?? "").trim();
  if (!country) return { error: "Choose a country." };

  const { error } = await supabase.from("profiles").update({ country }).eq("id", profile.id);
  if (error) return { error: error.message };

  revalidatePath(`/${profile.account_type}/dashboard`);
  revalidatePath(`/${profile.account_type}/wallet`);
  return { success: "Regional settings updated." };
}
