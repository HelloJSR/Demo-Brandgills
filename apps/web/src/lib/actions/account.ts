"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { isSupportedCountry } from "@/lib/currency";

export type ActionState = { error?: string; success?: string } | undefined;

export async function updateCountry(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const profile = await getCurrentProfile();
  const supabase = await createClient();
  const country = String(formData.get("country") ?? "").trim().toUpperCase();
  if (!isSupportedCountry(country)) return { error: "Choose a country." };

  const { error } = await supabase.from("profiles").update({ country }).eq("id", profile.id);
  if (error) return { error: error.message };

  // Every page shows money in this currency — refresh them all.
  revalidatePath("/", "layout");
  return { success: "Regional settings updated." };
}
