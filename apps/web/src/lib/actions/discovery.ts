"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { getPlatformSettings } from "@/lib/platform-settings";
import { accessCost } from "@brandgills/shared";
import { gateActionFeature } from "@/lib/features";
import { getAccessRule } from "@/lib/access";
import { isCreatorHiddenFromBrands } from "@/lib/creator-visibility";
import { checkPlanLimit } from "@/lib/plan-limits";
import { setupPending } from "@/lib/setup-pending";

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
  if (await isCreatorHiddenFromBrands(creatorId)) return { error: "This creator isn't available." };
  const supabase = await createClient();

  const { data: existing } = await supabase
    .from("creator_unlocks")
    .select("brand_id")
    .eq("brand_id", profile.id)
    .eq("creator_id", creatorId)
    .maybeSingle();
  if (existing) return { success: "Already unlocked." };

  // The plan's cap on creator profiles unlocked per membership period.
  const unlockLimit = await checkPlanLimit(profile.id, "rule.creator_profile");
  if (!unlockLimit.ok) return { error: unlockLimit.error };
  const unlockCost = accessCost(await getAccessRule("creator_profile", profile.id));
  if ((profile.credits ?? 0) < unlockCost) {
    return { error: `You need ${unlockCost} credits to unlock this creator — you have ${profile.credits ?? 0}. Top up from Wallet.` };
  }

  if (unlockCost > 0) {
    const { error: creditError } = await supabase.from("credit_transactions").insert({
      profile_id: profile.id,
      type: "unlock_creator",
      description: "Unlocked from Find Creators",
      amount: unlockCost,
      direction: "debit",
    });
    if (creditError) return { error: creditError.message };
  }

  const { error } = await supabase.from("creator_unlocks").insert({ brand_id: profile.id, creator_id: creatorId });
  if (error) return { error: error.message };

  revalidatePath("/brand/discovery");
  revalidatePath(`/brand/discovery/${creatorId}`);
  revalidatePath("/brand/campaigns/applications");
  return { success: "Profile unlocked." };
}

/** Form-action wrapper for <UnlockButton> (Creators Applications → "Unlock profile"). */
export async function unlockCreatorForm(creatorId: string, _prev: ActionState, _formData: FormData): Promise<ActionState> {
  return unlockCreator(creatorId);
}

// -----------------------------------------------------------------------
// Brand: add / remove a creator on the shortlist (saved per account,
// migration 0047). The grid updates optimistically; this persists it.
// -----------------------------------------------------------------------
export async function setShortlisted(creatorId: string, on: boolean): Promise<ActionState> {
  const profile = await getCurrentProfile();
  if (profile.account_type !== "brand" && profile.account_type !== "agency") return { error: "Only brands have a shortlist." };
  if (on) {
    const gate = await gateActionFeature(profile.id, "brand.discovery_shortlist");
    if (!gate.ok) return { error: gate.error };
  }
  const supabase = await createClient();
  const { error } = on
    ? await supabase.from("brand_creator_lists").upsert({ brand_id: profile.id, creator_id: creatorId, list: "shortlist", updated_at: new Date().toISOString() }, { onConflict: "brand_id,list,creator_id" })
    : await supabase.from("brand_creator_lists").delete().eq("brand_id", profile.id).eq("creator_id", creatorId).eq("list", "shortlist");
  if (error) return { error: /brand_creator_lists/.test(error.message) ? setupPending("Saving the shortlist needs migration 0047.") : error.message };
  return { success: on ? "Shortlisted." : "Removed from shortlist." };
}
