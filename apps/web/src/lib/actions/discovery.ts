"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { UNLOCK_CREATOR_CREDITS } from "@brandgills/shared";

export type ActionState = { error?: string; success?: string } | undefined;

// -----------------------------------------------------------------------
// Brand: spend credits to reveal a creator's handle/full profile from the
// discovery roster. Same creator_unlocks pattern as the direct-invite flow
// and campaign-application approval — unlocking once covers all of them.
// -----------------------------------------------------------------------
export async function unlockCreator(creatorId: string): Promise<ActionState> {
  const profile = await getCurrentProfile();
  if (profile.account_type !== "brand" && profile.account_type !== "agency") {
    return { error: "Only brands can unlock creators." };
  }
  const supabase = await createClient();

  const { data: existing } = await supabase
    .from("creator_unlocks")
    .select("brand_id")
    .eq("brand_id", profile.id)
    .eq("creator_id", creatorId)
    .maybeSingle();
  if (existing) return { success: "Already unlocked." };

  if ((profile.credits ?? 0) < UNLOCK_CREATOR_CREDITS) {
    return { error: `You need ${UNLOCK_CREATOR_CREDITS} credits to unlock this creator — you have ${profile.credits ?? 0}. Top up from Wallet.` };
  }

  const { error: creditError } = await supabase.from("credit_transactions").insert({
    profile_id: profile.id,
    type: "unlock_creator",
    description: "Unlocked from Creator Discovery",
    amount: UNLOCK_CREATOR_CREDITS,
    direction: "debit",
  });
  if (creditError) return { error: creditError.message };

  const { error } = await supabase.from("creator_unlocks").insert({ brand_id: profile.id, creator_id: creatorId });
  if (error) return { error: error.message };

  revalidatePath("/brand/discovery");
  return { success: "Profile unlocked." };
}
