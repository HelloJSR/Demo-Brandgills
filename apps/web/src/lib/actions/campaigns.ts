"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getCurrentProfile } from "@/lib/auth/require-role";
import {
  CAMPAIGN_TYPES,
  CAMPAIGN_PLATFORMS,
  CAMPAIGN_CONTENT_FORMATS,
  CONTENT_FORMAT_FIELDS,
  EXECUTION_MODES,
  type CampaignBriefType,
  type CampaignContentRequirement,
} from "@brandgills/shared";

export type ActionState = { error?: string; success?: string } | undefined;

function revalidateCampaigns() {
  revalidatePath("/brand/campaigns");
  revalidatePath("/brand/dashboard");
  revalidatePath("/brand/wallet");
}

// -----------------------------------------------------------------------
// Brand: post a new campaign brief. The full budget is locked out of the
// brand's wallet immediately (escrow-style), same pattern as fundEscrow in
// the Collaboration flow — funds sit reserved until applications are
// reviewed and creators are paid out.
// -----------------------------------------------------------------------
export async function createCampaign(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const profile = await getCurrentProfile();
  if (profile.account_type !== "brand" && profile.account_type !== "agency") {
    return { error: "Only brands can post a campaign brief." };
  }
  const supabase = await createClient();

  const campaignType = String(formData.get("campaign_type") ?? "paid") as CampaignBriefType;
  const title = String(formData.get("title") ?? "").trim();
  const category = String(formData.get("category") ?? "").trim();
  const budgetRaw = String(formData.get("budget") ?? "").trim();
  const slotsRaw = String(formData.get("creator_slots") ?? "").trim();
  const location = String(formData.get("location") ?? "").trim();
  const followerTier = String(formData.get("follower_tier") ?? "").trim();
  const executionMode = String(formData.get("execution_mode") ?? "").trim();
  const startDate = String(formData.get("start_date") ?? "").trim();
  const deadline = String(formData.get("application_deadline") ?? "").trim();
  const description = String(formData.get("description") ?? "").trim();
  const platforms = formData.getAll("platforms").map(String).filter((p) => CAMPAIGN_PLATFORMS.includes(p as (typeof CAMPAIGN_PLATFORMS)[number]));
  const deliverables = formData.getAll("content_formats").map(String).filter((f) => CAMPAIGN_CONTENT_FORMATS.includes(f as (typeof CAMPAIGN_CONTENT_FORMATS)[number]));

  if (!CAMPAIGN_TYPES.includes(campaignType)) return { error: "Choose a campaign type." };
  if (!title) return { error: "Enter a campaign title." };
  if (!category) return { error: "Choose a category." };
  const budget = Number(budgetRaw);
  if (!budget || budget <= 0) return { error: "Enter a valid campaign budget." };
  const creatorSlots = Math.max(1, Math.round(Number(slotsRaw) || 1));
  if (platforms.length === 0) return { error: "Select at least one platform." };
  if (!location) return { error: "Enter a campaign location." };
  if (!followerTier) return { error: "Choose a follower requirement." };
  if (!startDate) return { error: "Choose a start date." };
  if (!deadline) return { error: "Choose an application deadline." };
  if (deliverables.length === 0) return { error: "Select at least one required content format." };
  if (!EXECUTION_MODES.some((m) => m.value === executionMode)) return { error: "Choose an execution / delivery mode." };

  let coverUrl: string | null = null;
  const coverFile = formData.get("cover_photo");
  if (coverFile instanceof File && coverFile.size > 0) {
    if (!coverFile.type.startsWith("image/")) return { error: "Cover photo must be an image file." };
    if (coverFile.size > 5 * 1024 * 1024) return { error: "Cover photo must be under 5MB." };
    const ext = coverFile.name.split(".").pop() || "jpg";
    const path = `${profile.id}/${Date.now()}.${ext}`;
    const { error: uploadError } = await supabase.storage.from("campaign-media").upload(path, coverFile, { contentType: coverFile.type });
    if (uploadError) return { error: uploadError.message };
    const { data: publicUrlData } = supabase.storage.from("campaign-media").getPublicUrl(path);
    coverUrl = publicUrlData.publicUrl;
  }

  const contentRequirements: CampaignContentRequirement[] = deliverables.map((format) => {
    const fields = CONTENT_FORMAT_FIELDS[format as keyof typeof CONTENT_FORMAT_FIELDS] ?? [];
    const req: CampaignContentRequirement = { format };
    for (const field of fields) {
      req[field.key] = String(formData.get(field.key) ?? field.defaultValue);
    }
    return req;
  });

  if (campaignType === "paid") {
    if ((profile.wallet_balance ?? 0) < budget) {
      return {
        error: `Insufficient wallet balance. This brief needs ${budget} locked in escrow — you have ${profile.wallet_balance ?? 0}. Top up from Wallet.`,
      };
    }
  }

  const { data: campaign, error: campaignError } = await supabase
    .from("campaigns")
    .insert({
      brand_id: profile.id,
      title,
      description: description || null,
      campaign_type: campaignType,
      visibility: "public",
      status: "applications_open",
      budget,
      category,
      creator_slots: creatorSlots,
      platforms,
      location: location || null,
      follower_tier: followerTier || null,
      execution_mode: executionMode || null,
      deliverables,
      content_requirements: contentRequirements,
      cover_url: coverUrl,
      start_date: startDate || null,
      application_deadline: deadline || null,
    })
    .select("id")
    .single();
  if (campaignError || !campaign) return { error: campaignError?.message ?? "Could not post the campaign brief." };

  if (campaignType === "paid") {
    // wallet_transactions only allows admin-authored inserts under RLS (it's
    // a financial ledger — no client, even the owner's own, should be able
    // to write it directly). This action has already validated the balance
    // and business rules above, so it's a trusted, server-only insert.
    const admin = createAdminClient();
    const { error: txError } = await admin.from("wallet_transactions").insert({
      profile_id: profile.id,
      type: "campaign_escrow_lock",
      description: `Escrow locked for campaign brief "${title}"`,
      amount: budget,
      direction: "debit",
    });
    if (txError) {
      // The campaign row and its escrow lock must exist together or not at
      // all — PostgREST gives no cross-call transaction, so undo the insert
      // by hand rather than leave a campaign with no funds actually locked.
      await supabase.from("campaigns").delete().eq("id", campaign.id);
      return { error: txError.message };
    }
  }

  revalidateCampaigns();
  redirect("/brand/campaigns");
}
