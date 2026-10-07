"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { brandIdentityRuleFor, getAccessRule, performUnlock } from "@/lib/access";

export type ActionState = { error?: string; success?: string } | undefined;

// User-facing unlock actions for the Access Control Center lock points.
// Each validates that the viewer is allowed to unlock this particular target
// before any credits move.

/** Creator: reveal which brand posted a campaign (per campaign). */
export async function unlockCampaignBrand(campaignId: string, _prev: ActionState, _formData: FormData): Promise<ActionState> {
  const profile = await getCurrentProfile();
  if (profile.account_type !== "creator") return { error: "Only creators can unlock campaign brands." };

  const supabase = await createClient();
  const { data: campaign } = await supabase.from("campaigns").select("id, campaign_type").eq("id", campaignId).maybeSingle();
  if (!campaign) return { error: "Campaign not found." };

  const result = await performUnlock(profile.id, brandIdentityRuleFor(campaign.campaign_type), campaign.id);
  if (!result.ok) return { error: result.error };

  revalidatePath("/creator/campaigns");
  revalidatePath(`/creator/campaigns/${campaignId}`);
  revalidatePath(`/creator/campaigns/${campaignId}/apply`);
  revalidatePath("/creator/wallet");
  return { success: result.charged > 0 ? `Unlocked for ${result.charged} credits.` : "Unlocked." };
}

/** Brand or creator: open contact sharing in one collaboration's chat. */
export async function unlockChatContact(_collaborationId: string, _prev: ActionState, _formData: FormData): Promise<ActionState> {
  // Contact details are never shared in chat, for any price.
  return { error: "Sharing contact details isn't allowed on BrandGills." };
}
