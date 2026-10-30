"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { notifyProfile } from "@/lib/notify";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { countWordsOf } from "@/lib/markdown-lite";
import { imageSize } from "@/lib/image-size";
import { CAMPAIGN_BANNER_LABEL, bannerSizeError } from "@/lib/campaign-banner";
import { fmtCurrencyLocalized, inrToLocal, localToInr } from "@/lib/currency";
import { brandFeePctFor, getPlatformSettings, platformFeeFor } from "@/lib/platform-settings";
import { gateActionFeature } from "@/lib/features";
import { getAccessRule } from "@/lib/access";
import { brandNeedsMembership, MEMBERSHIP_REQUIRED_MESSAGE } from "@/lib/brand-membership";
import { checkPlanLimit } from "@/lib/plan-limits";
import {
  CAMPAIGN_TYPES,
  CAMPAIGN_PLATFORMS,
  CAMPAIGN_CONTENT_FORMATS,
  CONTENT_FORMAT_FIELDS,
  EXECUTION_MODES,
  CAMPAIGN_DESCRIPTION_MIN_WORDS,
  accessCost,
  CAMPAIGN_DESCRIPTION_MAX_WORDS,
  type CampaignBriefType,
  type CampaignContentRequirement,
  type CampaignEligibility,
} from "@brandgills/shared";

const CAMPAIGN_VISIBILITIES = ["public", "invite_only", "private"] as const;
type CampaignVisibility = (typeof CAMPAIGN_VISIBILITIES)[number];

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
  if (brandNeedsMembership(profile)) return { error: MEMBERSHIP_REQUIRED_MESSAGE };
  const supabase = await createClient();

  const campaignType = String(formData.get("campaign_type") ?? "paid") as CampaignBriefType;
  const title = String(formData.get("title") ?? "").trim();
  const categoryChoice = String(formData.get("category") ?? "").trim();
  const categoryOther = String(formData.get("category_other") ?? "").trim().slice(0, 80);
  // "Other": the brand's own wording becomes the niche.
  const category = categoryChoice === "Other" ? categoryOther : categoryChoice;
  const customTypeDetails = String(formData.get("custom_type_details") ?? "").trim().slice(0, 300);
  const budgetRaw = String(formData.get("budget") ?? "").trim();
  const slotsRaw = String(formData.get("creator_slots") ?? "").trim();
  const location = String(formData.get("location") ?? "").trim();
  const followerTier = String(formData.get("follower_tier") ?? "").trim();
  const executionMode = String(formData.get("execution_mode") ?? "").trim();
  const visitLocation = String(formData.get("visit_location") ?? "").trim();
  const visitDate = String(formData.get("visit_date") ?? "").trim();
  const visitTime = String(formData.get("visit_time") ?? "").trim();
  const startDate = String(formData.get("start_date") ?? "").trim();
  const deadline = String(formData.get("application_deadline") ?? "").trim();
  const description = String(formData.get("description") ?? "").trim();
  const platforms = formData.getAll("platforms").map(String).filter((p) => CAMPAIGN_PLATFORMS.includes(p as (typeof CAMPAIGN_PLATFORMS)[number]));
  const deliverables = formData.getAll("content_formats").map(String).filter((f) => CAMPAIGN_CONTENT_FORMATS.includes(f as (typeof CAMPAIGN_CONTENT_FORMATS)[number]));

  const visibilityRaw = String(formData.get("visibility") ?? "public").trim();
  const visibility: CampaignVisibility = CAMPAIGN_VISIBILITIES.includes(visibilityRaw as CampaignVisibility)
    ? (visibilityRaw as CampaignVisibility)
    : "public";
  const invitedCreatorIds = Array.from(new Set(formData.getAll("invited_creator_ids").map(String).filter(Boolean)));

  // Eligibility filters are all optional — stored as-is in campaigns.eligibility.
  const languages = String(formData.get("languages") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  const minFollowersRaw = String(formData.get("min_followers") ?? "").trim();
  const maxFollowersRaw = String(formData.get("max_followers") ?? "").trim();
  const minEngagementRaw = String(formData.get("min_engagement") ?? "").trim();
  const audienceMinFemaleRaw = String(formData.get("audience_min_female_pct") ?? "").trim();
  const audienceAgeBands = formData.getAll("audience_age_bands").map(String);
  const audienceLocations = String(formData.get("audience_locations") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  const eligibility: CampaignEligibility = {
    ...(languages.length ? { languages } : {}),
    ...(minFollowersRaw ? { min_followers: Number(minFollowersRaw) } : {}),
    ...(maxFollowersRaw ? { max_followers: Number(maxFollowersRaw) } : {}),
    ...(minEngagementRaw ? { min_engagement: Number(minEngagementRaw) } : {}),
    ...(audienceMinFemaleRaw ? { audience_min_female_pct: Number(audienceMinFemaleRaw) } : {}),
    ...(audienceAgeBands.length ? { audience_age_bands: audienceAgeBands } : {}),
    ...(audienceLocations.length ? { audience_locations: audienceLocations } : {}),
  };

  if (!CAMPAIGN_TYPES.includes(campaignType)) return { error: "Choose a campaign type." };
  if (!title) return { error: "Enter a campaign title." };
  if (categoryChoice === "Other" && !categoryOther) return { error: "You picked Other — tell us your category." };
  if (!category) return { error: "Choose a category." };
  if (campaignType === "custom" && !customTypeDetails) return { error: "You picked a custom campaign — describe it." };
  // Counted without formatting marks — same as the editor's live count.
  const descriptionWordCount = countWordsOf(description);
  if (descriptionWordCount < CAMPAIGN_DESCRIPTION_MIN_WORDS || descriptionWordCount > CAMPAIGN_DESCRIPTION_MAX_WORDS) {
    return { error: `Campaign brief / description must be between ${CAMPAIGN_DESCRIPTION_MIN_WORDS} and ${CAMPAIGN_DESCRIPTION_MAX_WORDS} words.` };
  }
  // Entered in the brand's own currency; stored in INR. Spending the whole
  // (rounded) wallet balance shouldn't fail on conversion rounding.
  const localBudget = Number(budgetRaw);
  const walletBalance = profile.wallet_balance ?? 0;
  const budget =
    localBudget <= inrToLocal(walletBalance, profile.country)
      ? Math.min(localToInr(localBudget, profile.country), walletBalance)
      : localToInr(localBudget, profile.country);
  if (!budget || budget <= 0) return { error: "Enter a valid campaign budget." };
  const creatorSlots = Math.max(1, Math.round(Number(slotsRaw) || 1));
  if (platforms.length === 0) return { error: "Select at least one platform." };
  if (!location) return { error: "Enter a campaign location." };
  if (!followerTier) return { error: "Choose a follower requirement." };
  if (!startDate) return { error: "Choose a start date." };
  if (!deadline) return { error: "Choose an application deadline." };
  if (deliverables.length === 0) return { error: "Select at least one required content format." };
  if (!EXECUTION_MODES.some((m) => m.value === executionMode)) return { error: "Choose an execution / delivery mode." };
  if (executionMode === "onsite" && (!visitLocation || !visitDate || !visitTime)) {
    return { error: "On-site visits need a location, date and time." };
  }

  let coverUrl: string | null = null;
  const coverFile = formData.get("cover_photo");
  if (coverFile instanceof File && coverFile.size > 0) {
    if (!coverFile.type.startsWith("image/")) return { error: "Cover photo must be an image file." };
    if (coverFile.size > 5 * 1024 * 1024) return { error: "Cover photo must be under 5MB." };
    // Banners have one fixed size so they show whole on every card and page.
    const size = imageSize(new Uint8Array(await coverFile.arrayBuffer()));
    if (!size) return { error: `Couldn't read this image's size — upload a PNG, JPG or WebP banner of ${CAMPAIGN_BANNER_LABEL}.` };
    const sizeError = bannerSizeError(size.width, size.height);
    if (sizeError) return { error: sizeError };
    const ext = coverFile.name.split(".").pop() || "jpg";
    const path = `${profile.id}/${Date.now()}.${ext}`;
    const { error: uploadError } = await supabase.storage.from("campaign-media").upload(path, coverFile, { contentType: coverFile.type });
    if (uploadError) {
      console.error("createCampaign cover upload failed:", uploadError.message);
      return { error: "We couldn't upload the cover photo. Please try a different image." };
    }
    const { data: publicUrlData } = supabase.storage.from("campaign-media").getPublicUrl(path);
    coverUrl = publicUrlData.publicUrl;
  } else if (formData.get("remove_cover") !== "on") {
    // Duplicated campaign: reuse the original cover (only this brand's own uploads).
    const existing = String(formData.get("existing_cover_url") ?? "");
    if (existing.includes(`/campaign-media/${profile.id}/`)) coverUrl = existing;
  }

  const contentRequirements: CampaignContentRequirement[] = deliverables.map((format) => {
    const fields = CONTENT_FORMAT_FIELDS[format as keyof typeof CONTENT_FORMAT_FIELDS] ?? [];
    const req: CampaignContentRequirement = { format };
    for (const field of fields) {
      req[field.key] = String(formData.get(field.key) ?? field.defaultValue);
    }
    return req;
  });

  // The brand fee is secured together with the budget and paid to BrandGills deal by deal as the work completes.
  const brandFeePct = campaignType === "paid" ? brandFeePctFor(await getPlatformSettings()) : 0;
  const brandFee = platformFeeFor(budget, brandFeePct);
  const toSecure = Math.round((budget + brandFee) * 100) / 100;
  if (campaignType === "paid") {
    if (walletBalance < toSecure) {
      return {
        error: `Insufficient wallet balance. This brief needs ${fmtCurrencyLocalized(toSecure, profile.country)} secured${brandFee > 0 ? ` (${fmtCurrencyLocalized(budget, profile.country)} budget + ${fmtCurrencyLocalized(brandFee, profile.country)} platform fee)` : ""} — you have ${fmtCurrencyLocalized(walletBalance, profile.country)}. Top up from Wallet.`,
      };
    }
  }

  // Invite-only: check credits for any not-yet-unlocked creators up front,
  // before creating anything — same fail-fast pattern as the escrow check
  // above, so a brand short on credits never ends up with an orphan campaign.
  let alreadyUnlockedIds = new Set<string>();
  const unlockCost = accessCost(await getAccessRule("creator_profile", profile.id));
  if (visibility === "invite_only" && invitedCreatorIds.length > 0) {
    const { data: unlocks } = await supabase
      .from("creator_unlocks")
      .select("creator_id")
      .eq("brand_id", profile.id)
      .in("creator_id", invitedCreatorIds);
    alreadyUnlockedIds = new Set((unlocks ?? []).map((u) => u.creator_id));
    const newUnlockCount = invitedCreatorIds.filter((id) => !alreadyUnlockedIds.has(id)).length;
    if (newUnlockCount > 0) {
      const unlockLimit = await checkPlanLimit(profile.id, "rule.creator_profile", newUnlockCount);
      if (!unlockLimit.ok) return { error: unlockLimit.error };
    }
    const creditsNeeded = newUnlockCount * unlockCost;
    if (creditsNeeded > (profile.credits ?? 0)) {
      return {
        error: `Inviting ${invitedCreatorIds.length} creator(s) needs ${creditsNeeded} credits to unlock the new ones — you have ${profile.credits ?? 0}. Top up from Wallet.`,
      };
    }
  }

  // Access Control: posting a campaign may be turned off or cost credits.
  const postGate = await gateActionFeature(profile.id, "brand.campaign_create");
  if (!postGate.ok) return { error: postGate.error };

  const { data: campaign, error: campaignError } = await supabase
    .from("campaigns")
    .insert({
      brand_id: profile.id,
      title,
      description: (campaignType === "custom" ? `Custom campaign — ${customTypeDetails}\n\n${description}` : description) || null,
      campaign_type: campaignType,
      visibility,
      status: visibility === "private" ? "draft" : "applications_open",
      budget,
      category,
      creator_slots: creatorSlots,
      platforms,
      location: location || null,
      follower_tier: followerTier || null,
      execution_mode: executionMode || null,
      visit_location: executionMode === "onsite" ? visitLocation : null,
      visit_date: executionMode === "onsite" ? visitDate : null,
      visit_time: executionMode === "onsite" ? visitTime : null,
      eligibility,
      deliverables,
      content_requirements: contentRequirements,
      cover_url: coverUrl,
      start_date: startDate || null,
      application_deadline: deadline || null,
    })
    .select("id")
    .single();
  if (campaignError || !campaign) {
    if (campaignError) console.error("createCampaign insert failed:", campaignError.message);
    return { error: "We couldn't post your campaign brief right now. Please try again in a moment." };
  }

  if (campaignType === "paid") {
    // wallet_transactions only allows admin-authored inserts under RLS (it's
    // a financial ledger — no client, even the owner's own, should be able
    // to write it directly). This action has already validated the balance
    // and business rules above, so it's a trusted, server-only insert.
    const admin = createAdminClient();
    // One row for both, so they are secured together or not at all; platform_fee is the fee part.
    const lockRow = {
      profile_id: profile.id,
      type: "campaign_escrow_lock",
      description: brandFee > 0 ? `Funds secured for campaign brief "${title}" (budget + ${brandFeePct}% platform fee)` : `Funds secured for campaign brief "${title}"`,
      amount: toSecure,
      direction: "debit",
      ...(brandFee > 0 ? { platform_fee: brandFee } : {}),
    };
    // campaign_id comes from migration 0061; until it has run, lock without the link.
    let { error: txError } = await admin.from("wallet_transactions").insert({ ...lockRow, campaign_id: campaign.id });
    if (txError && /campaign_id/.test(txError.message)) ({ error: txError } = await admin.from("wallet_transactions").insert(lockRow));
    if (txError) {
      // The campaign row and its escrow lock must exist together or not at
      // all — PostgREST gives no cross-call transaction, so undo the insert
      // by hand rather than leave a campaign with no funds actually locked.
      await supabase.from("campaigns").delete().eq("id", campaign.id);
      console.error("createCampaign escrow lock failed:", txError.message);
      return { error: "We couldn't secure the funds for this campaign. Please try again." };
    }
  }

  // Invite-only: send an invitation collaboration (+ draft agreement + chat
  // thread) to each selected creator, same shape createCollaboration()
  // builds for a 1:1 invite, just seeded from the campaign's own terms
  // instead of a custom amount/deadline per creator.
  if (visibility === "invite_only" && invitedCreatorIds.length > 0) {
    const payoutPerCreator = Math.round(budget / creatorSlots);
    for (const creatorId of invitedCreatorIds) {
      if (!alreadyUnlockedIds.has(creatorId)) {
        if (unlockCost > 0) {
          await supabase.from("credit_transactions").insert({
            profile_id: profile.id,
            type: "unlock_creator",
            description: `Unlocked creator for campaign "${title}"`,
            amount: unlockCost,
            direction: "debit",
          });
        }
        await supabase.from("creator_unlocks").insert({ brand_id: profile.id, creator_id: creatorId });
      }

      const { data: collab } = await supabase
        .from("collaborations")
        .insert({
          campaign_id: campaign.id,
          brand_id: profile.id,
          creator_id: creatorId,
          stage: "invitation",
          amount: payoutPerCreator,
          deadline: deadline || null,
          platform: platforms[0] ?? null,
        })
        .select("id")
        .single();
      if (!collab) continue;

      await supabase.from("agreements").insert({
        collaboration_id: collab.id,
        amount: payoutPerCreator,
        status: "draft",
        deliverables_text: deliverables.join(", ") || null,
      });
      await supabase.from("chat_threads").insert({
        campaign_id: campaign.id,
        collaboration_id: collab.id,
        brand_id: profile.id,
        creator_id: creatorId,
      });
      await notifyProfile(creatorId, {
        category: "collaboration",
        title: "New campaign invitation",
        sub: `${profile.business_name || profile.full_name || "A brand"} invited you to "${title}".`,
        link: `/creator/collaborations/${collab.id}`,
      });
    }
  }

  revalidateCampaigns();
  redirect("/brand/campaigns");
}

// -----------------------------------------------------------------------
// Brand: archive / restore a campaign. Archiving only hides it from the
// main list (migration 0046) — status and collaborations stay as they are.
// Only finished (or never-published) campaigns can be archived, so nothing
// live disappears from view.
// -----------------------------------------------------------------------
const ARCHIVABLE = new Set(["draft", "completed", "cancelled"]);

export async function setCampaignArchived(campaignId: string, archive: boolean): Promise<ActionState> {
  const profile = await getCurrentProfile();
  const supabase = await createClient();
  const { data: c } = await supabase.from("campaigns").select("id, status").eq("id", campaignId).eq("brand_id", profile.id).maybeSingle();
  if (!c) return { error: "Campaign not found." };
  if (archive && !ARCHIVABLE.has(c.status)) return { error: "Only draft, completed or cancelled campaigns can be archived." };

  const { error } = await supabase
    .from("campaigns")
    .update({ archived_at: archive ? new Date().toISOString() : null })
    .eq("id", campaignId)
    .eq("brand_id", profile.id);
  if (error) return { error: /archived_at/.test(error.message) ? "Archiving isn't set up yet (run migration 0046)." : error.message };
  revalidatePath("/brand/campaigns");
  revalidatePath(`/brand/campaigns/${campaignId}`);
  return { success: archive ? "Campaign archived." : "Campaign restored." };
}

// Access Control → "Duplicate a campaign": gate, then open the pre-filled form.
export async function startCampaignDuplicate(campaignId: string, _prev: ActionState, _formData: FormData): Promise<ActionState> {
  const profile = await getCurrentProfile();
  const gate = await gateActionFeature(profile.id, "brand.campaign_duplicate");
  if (!gate.ok) return { error: gate.error };
  redirect(`/brand/campaigns/new?from=${encodeURIComponent(campaignId)}`);
}
