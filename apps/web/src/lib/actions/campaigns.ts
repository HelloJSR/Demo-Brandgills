"use server";

import { revalidatePath } from "next/cache";
import { CREATOR_REQUESTS_LINK } from "@/lib/notification-links";
import { isCreatorHiddenFromBrands } from "@/lib/creator-visibility";
import { inviteBlockReason } from "@/lib/campaign-invite-rules";
import { summarizeContentRequirements } from "@/lib/chat-data";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { notifyProfile } from "@/lib/notify";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { countWordsOf } from "@/lib/markdown-lite";
import { imageSize } from "@/lib/image-size";
import { bannerSizeError } from "@/lib/campaign-banner";
import { MIN_CHARGE_INR, fmtCurrencyLocalized, inrToLocal, localToInr } from "@/lib/currency";
import { brandFeePctFor, getPlatformSettings, platformFeeFor } from "@/lib/platform-settings";
import { gateActionFeature } from "@/lib/features";
import { getAccessRule } from "@/lib/access";
import { brandNeedsMembership, MEMBERSHIP_REQUIRED_MESSAGE } from "@/lib/brand-membership";
import { checkPlanLimit } from "@/lib/plan-limits";
import { parseScheduleInput, visitTimeText } from "@/lib/campaign-schedule";
import { countryName } from "@/lib/geo-regions";
import {
  OFFERED_CAMPAIGN_TYPES,
  CAMPAIGN_PLATFORMS,
  MAX_DEADLINE_DAYS,
  type DeadlineFrom,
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
import { setupPending } from "@/lib/setup-pending";
import { getFollowerTiers } from "@/lib/follower-tiers-server";
import { refundUnusedCampaignFunds, unusedCampaignFunds } from "@/lib/campaign-funds";

const CAMPAIGN_VISIBILITIES = ["public", "invite_only", "private"] as const;
type CampaignVisibility = (typeof CAMPAIGN_VISIBILITIES)[number];

/** `topUpLocal`: the wallet is short; pay this much (the brand's own currency) and post again. */
export type ActionState = { error?: string; success?: string; topUpLocal?: number } | undefined;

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
/** YYYY-MM-DD plus n days. */
function addDaysIso(day: string, n: number): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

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
  const budgetRaw = String(formData.get("budget") ?? "").trim();
  // Barter: no money, the brand describes the product or service instead.
  const barterOffer = String(formData.get("barter_offer") ?? "").replace(/\s+/g, " ").trim().slice(0, 300);
  const slotsRaw = String(formData.get("creator_slots") ?? "").trim();
  const location = String(formData.get("location") ?? "").trim();
  const followerTier = String(formData.get("follower_tier") ?? "").trim();
  const executionMode = String(formData.get("execution_mode") ?? "").trim();
  const visitLocation = String(formData.get("visit_location") ?? "").trim();
  const startDate = String(formData.get("start_date") ?? "").trim();
  const endDateRaw = String(formData.get("end_date") ?? "").trim();
  const deadlineInput = String(formData.get("application_deadline") ?? "").trim();
  // Deliverable deadline: "after" = within N days of the visit / product / selection; "fixed" = by a date.
  const deadlineMode = String(formData.get("deadline_mode") ?? "fixed") === "after" ? "after" : "fixed";
  const deadlineDays = Math.round(Number(formData.get("deadline_days") ?? 0));
  const deadlineFromRaw = String(formData.get("deadline_from") ?? "");
  const description = String(formData.get("description") ?? "").trim();
  const platforms = formData.getAll("platforms").map(String).filter((p) => CAMPAIGN_PLATFORMS.includes(p as (typeof CAMPAIGN_PLATFORMS)[number]));
  const deliverables = formData.getAll("content_formats").map(String).filter((f) => CAMPAIGN_CONTENT_FORMATS.includes(f as (typeof CAMPAIGN_CONTENT_FORMATS)[number]));

  const visibilityRaw = String(formData.get("visibility") ?? "public").trim();
  const visibility: CampaignVisibility = CAMPAIGN_VISIBILITIES.includes(visibilityRaw as CampaignVisibility)
    ? (visibilityRaw as CampaignVisibility)
    : "public";
  const invitedCreatorIds = Array.from(new Set(formData.getAll("invited_creator_ids").map(String).filter(Boolean)));
  // "Selected Creators (Invite Only)" is no longer offered for new campaigns.
  if (visibilityRaw === "invite_only") return { error: "Choose Public or Private / Draft for this campaign." };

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
    ...(campaignType === "barter" ? { barter_offer: barterOffer } : {}),
  };

  if (!(OFFERED_CAMPAIGN_TYPES as readonly CampaignBriefType[]).includes(campaignType)) return { error: "Choose Paid or Barter as the campaign type." };
  if (!title) return { error: "Enter a campaign title." };
  if (categoryChoice === "Other" && !categoryOther) return { error: "You picked Other — tell us your category." };
  if (!category) return { error: "Choose a category." };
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
    campaignType !== "paid"
      ? 0
      : localBudget <= inrToLocal(walletBalance, profile.country)
        ? Math.min(localToInr(localBudget, profile.country), walletBalance)
        : localToInr(localBudget, profile.country);
  if (campaignType === "paid" && (!budget || budget <= 0)) return { error: "Enter a valid campaign budget." };
  if (campaignType === "barter" && barterOffer.length < 3) return { error: "Describe what creators get in exchange." };
  // Paid campaigns split the budget across the slots, so they need a number; barter may leave it empty = no limit.
  const openSlots = campaignType !== "paid" && !slotsRaw;
  if (campaignType === "paid" && !slotsRaw) return { error: "Enter how many creators you need — the budget is split across them." };
  const creatorSlots = openSlots ? 1 : Math.max(1, Math.round(Number(slotsRaw) || 1));
  if (openSlots) eligibility.open_slots = true;
  if (platforms.length === 0) return { error: "Select at least one platform." };
  if (!location) return { error: "Enter a campaign location." };
  // A campaign runs in the brand's own registered country (or online, anywhere).
  const isRemote = /^(remote|online|anywhere|worldwide|global)$/i.test(location);
  if (!isRemote && profile.country) {
    const home = countryName(profile.country).toLowerCase();
    if (!location.toLowerCase().endsWith(home)) return { error: `Pick a state and city in ${countryName(profile.country)}, your registered country.` };
  }
  if (!followerTier) return { error: "Choose a follower requirement." };
  if (!(await getFollowerTiers()).some((t) => t.value === followerTier)) return { error: "That follower requirement is no longer offered. Pick another one." };
  if (!startDate) return { error: "Choose a start date." };
  const scheduleModeRaw = String(formData.get("schedule_mode") ?? "");
  // A fixed date only makes sense for a one-day campaign or one on fixed dates.
  if (deadlineMode === "fixed") {
    if (scheduleModeRaw === "weekly") return { error: "A weekly campaign can't have one fixed deadline — choose “Within days of …” instead." };
    if (!deadlineInput) return { error: "Choose a deliverable deadline." };
  } else if (!(deadlineDays >= 1 && deadlineDays <= MAX_DEADLINE_DAYS)) {
    return { error: `Choose how many days creators get to deliver (1 to ${MAX_DEADLINE_DAYS}).` };
  }
  const deadlineFrom: DeadlineFrom = deadlineFromRaw === "visit" && executionMode === "onsite" ? "visit" : deadlineFromRaw === "product" ? "product" : deadlineFromRaw === "service" ? "service" : deadlineFromRaw === "approval" ? "approval" : executionMode === "onsite" ? "visit" : "product";
  // A day of leeway: the brand's "today" can still be yesterday on the server's clock.
  const earliest = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
  if (startDate < earliest) return { error: "The start date can't be in the past." };
  if (deadlineMode === "fixed" && deadlineInput < startDate) return { error: "The deliverable deadline can't be before the start date." };
  // One day ends on the start date. The end date is optional otherwise: a campaign on
  // chosen dates then ends on its last chosen date, a weekly one runs until the brand closes it.
  const lastChosenDate = formData
    .getAll("schedule_dates")
    .map((d) => String(d).trim())
    .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))
    .sort()
    .pop();
  const endDate = scheduleModeRaw === "single" ? startDate : endDateRaw || (scheduleModeRaw === "dates" ? (lastChosenDate ?? "") : "");
  const openEnded = scheduleModeRaw === "weekly" && !endDate;
  if (!openEnded && !/^\d{4}-\d{2}-\d{2}$/.test(endDate)) return { error: scheduleModeRaw === "dates" ? "Pick at least one campaign date." : "Choose an end date." };
  if (endDate && endDate < startDate) return { error: "The end date can't be before the start date." };
  // "Within N days": the latest possible day (last campaign day + N) goes in application_deadline,
  // so reminders, lists and countdowns keep a date to work with.
  const deadline = deadlineMode === "after" ? (endDate ? addDaysIso(endDate, deadlineDays) : "") : deadlineInput;
  eligibility.deadline_rule = deadlineMode === "after" ? { mode: "after", days: deadlineDays, from: deadlineFrom } : { mode: "fixed" };
  if (deliverables.length === 0) return { error: "Select at least one required content format." };
  if (!EXECUTION_MODES.some((m) => m.value === executionMode)) return { error: "Choose an execution / delivery mode." };
  if (executionMode === "onsite" && isRemote) return { error: "A remote campaign is online promotion only. Choose Product Shipment / Online, or untick Remote for an on-site visit." };
  if (executionMode === "onsite" && !visitLocation) return { error: "Enter where creators visit you." };
  // How the campaign runs (one day / chosen dates / weekly) and, on-site, when creators can visit.
  const timing = parseScheduleInput({
    mode: String(formData.get("schedule_mode") ?? ""),
    dates: formData.getAll("schedule_dates").map(String),
    weekdays: formData.getAll("schedule_weekdays").map(String),
    slotsJson: String(formData.get("visit_slots") ?? ""),
    startDate,
    deadline: endDate,
    earliest,
    onsite: executionMode === "onsite",
  });
  if ("error" in timing) return { error: timing.error };
  eligibility.schedule = timing.schedule;
  if (timing.slots.length) eligibility.visit_slots = timing.slots;
  // The day creators come in, when there is a single one to name (older screens read these two).
  const visitDate = timing.schedule.mode === "single" ? startDate : timing.schedule.mode === "dates" ? (timing.schedule.dates?.[0] ?? null) : null;
  const visitTime = visitTimeText(timing.slots, timing.schedule);

  let coverUrl: string | null = null;
  const coverFile = formData.get("cover_photo");
  if (coverFile instanceof File && coverFile.size > 0) {
    if (!coverFile.type.startsWith("image/")) return { error: "Cover photo must be an image file." };
    if (coverFile.size > 5 * 1024 * 1024) return { error: "The banner is too large. Upload the photo again and crop it." };
    // The form crops every banner to the 2:1 frame, so it shows whole on every card and page.
    const size = imageSize(new Uint8Array(await coverFile.arrayBuffer()));
    if (!size) return { error: "Couldn't read this banner. Upload a PNG, JPG or WebP photo and crop it again." };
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
  const brandFeePct = campaignType === "paid" ? brandFeePctFor(await getPlatformSettings(), profile) : 0;
  const brandFee = platformFeeFor(budget, brandFeePct);
  const toSecure = Math.round((budget + brandFee) * 100) / 100;
  if (campaignType === "paid") {
    if (walletBalance < toSecure) {
      // Straight to payment for the gap (whole units, never below what a card can be charged).
      const short = toSecure - walletBalance;
      return {
        topUpLocal: Math.ceil(inrToLocal(Math.max(short, MIN_CHARGE_INR), profile.country)),
        error: `Your wallet is short by ${fmtCurrencyLocalized(short, profile.country)} to post this campaign.`,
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
        error: `You picked ${invitedCreatorIds.length} creator${invitedCreatorIds.length === 1 ? "" : "s"}; ${newUnlockCount === invitedCreatorIds.length ? (newUnlockCount === 1 ? "this one isn't" : "none are") : `${newUnlockCount} ${newUnlockCount === 1 ? "isn't" : "aren't"}`} unlocked yet. Unlocking costs ${unlockCost} credit${unlockCost === 1 ? "" : "s"} per creator, so you need ${creditsNeeded} and have ${profile.credits ?? 0}. Buy credits in My Credits, or remove a creator in the Creators step.`,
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
      description: description || null,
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
      end_date: endDate || null,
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
        ...(campaignType === "barter" ? { payment_terms: `Barter, no money changes hands. In exchange: ${barterOffer}` } : {}),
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
        link: CREATOR_REQUESTS_LINK,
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
  if (error) return { error: /archived_at/.test(error.message) ? setupPending("Archiving isn't set up yet (run migration 0046).") : error.message };
  revalidatePath("/brand/campaigns");
  revalidatePath(`/brand/campaigns/${campaignId}`);
  return { success: archive ? "Campaign archived." : "Campaign restored." };
}

// -----------------------------------------------------------------------
// Brand: pause / resume, close and delete a campaign.
//  - Pause: hidden from creators and closed to new applications (status
//    "paused", migration 0093). Resume puts back the status it had.
//  - Close: the brief ends (status "completed"). Collaborations already
//    running carry on; secured money nobody used goes back to the wallet.
//  - Delete: only while no collaboration has started from it. Applications
//    go with it and unused secured money goes back to the wallet.
// -----------------------------------------------------------------------
const PAUSABLE = new Set(["published", "applications_open", "creator_selection"]);
const ENDED = new Set(["completed", "cancelled", "archived"]);

async function ownCampaign(campaignId: string) {
  const profile = await getCurrentProfile();
  const supabase = await createClient();
  const { data: c } = await supabase.from("campaigns").select("*").eq("id", campaignId).eq("brand_id", profile.id).maybeSingle();
  return { profile, supabase, c: c as { id: string; title: string; status: string; paused_from?: string | null } | null };
}

export async function setCampaignPaused(campaignId: string, pause: boolean): Promise<ActionState> {
  const { profile, supabase, c } = await ownCampaign(campaignId);
  if (!c) return { error: "Campaign not found." };
  if (pause && !PAUSABLE.has(c.status)) return { error: "Only a campaign that is live or choosing creators can be paused." };
  if (!pause && c.status !== "paused") return { error: "This campaign isn't paused." };
  const row = pause ? { status: "paused", paused_from: c.status } : { status: c.paused_from && PAUSABLE.has(c.paused_from) ? c.paused_from : "applications_open", paused_from: null };
  const { data: done, error } = await supabase.from("campaigns").update(row).eq("id", campaignId).eq("brand_id", profile.id).select("id");
  if (error) {
    if (/paused|enum|paused_from/i.test(error.message)) return { error: setupPending("Pausing campaigns needs migration 0093_pause_and_draft.sql. Run it in Supabase, then try again.") };
    return { error: "Couldn't update the campaign. Please try again." };
  }
  if (!done?.length) return { error: "Couldn't update the campaign. Your role may not allow it: ask a workspace admin." };
  revalidateCampaigns();
  revalidatePath(`/brand/campaigns/${campaignId}`);
  return { success: pause ? "Campaign paused. Creators can't see it or apply until you resume it." : "Campaign resumed. Creators can see it and apply again." };
}

export async function closeCampaign(campaignId: string): Promise<ActionState> {
  const { profile, supabase, c } = await ownCampaign(campaignId);
  if (!c) return { error: "Campaign not found." };
  if (ENDED.has(c.status)) return { error: "This campaign has already ended." };
  if (c.status === "draft") return { error: "A draft isn't live yet. Delete it instead." };
  const { data: done, error } = await supabase.from("campaigns").update({ status: "completed" }).eq("id", campaignId).eq("brand_id", profile.id).select("id");
  if (error || !done?.length) return { error: "Couldn't close the campaign. Your role may not allow it: ask a workspace admin." };
  const refund = await refundUnusedCampaignFunds(campaignId, profile.id, c.title, "closed");
  revalidateCampaigns();
  revalidatePath(`/brand/campaigns/${campaignId}`);
  if ("error" in refund) return { success: "Campaign closed. Returning the unused funds didn't go through: please contact support." };
  return { success: `Campaign closed.${refund.amount > 0 ? ` ${fmtCurrencyLocalized(refund.amount, profile.country)} of unused funds went back to your wallet.` : ""}` };
}

export async function deleteCampaign(campaignId: string): Promise<ActionState> {
  const { profile, supabase, c } = await ownCampaign(campaignId);
  if (!c) return { error: "Campaign not found." };
  const { count } = await createAdminClient().from("collaborations").select("id", { count: "exact", head: true }).eq("campaign_id", campaignId);
  if (count) return { error: `This campaign has ${count} collaboration${count === 1 ? "" : "s"}, so it can't be deleted. Close it instead: running collaborations carry on and you can archive it afterwards.` };
  // Work out the unused money first: deleting the campaign unlinks its ledger rows.
  const amount = await unusedCampaignFunds(campaignId, profile.id);
  const { data: gone, error } = await supabase.from("campaigns").delete().eq("id", campaignId).eq("brand_id", profile.id).select("id");
  if (error || !gone?.length) return { error: "Couldn't delete the campaign. Your role may not allow it: ask a workspace admin." };
  if (amount > 0) {
    const { error: refundError } = await createAdminClient()
      .from("wallet_transactions")
      .insert({ profile_id: profile.id, type: "campaign_escrow_refund", description: `Unused funds returned: campaign "${c.title}" was deleted`, amount, direction: "credit" });
    if (refundError) console.error(`deleteCampaign: refund of ${amount} for campaign ${campaignId} (brand ${profile.id}) failed:`, refundError.message);
  }
  revalidateCampaigns();
  redirect(`/brand/campaigns?deleted=1`);
}

// Access Control → "Duplicate a campaign": gate, then open the pre-filled form.
export async function startCampaignDuplicate(campaignId: string, _prev: ActionState, _formData: FormData): Promise<ActionState> {
  const profile = await getCurrentProfile();
  const gate = await gateActionFeature(profile.id, "brand.campaign_duplicate");
  if (!gate.ok) return { error: gate.error };
  redirect(`/brand/campaigns/new?from=${encodeURIComponent(campaignId)}`);
}

// -----------------------------------------------------------------------
// Brand, from a chat: invite the same creator to another of its live
// campaigns. Same invitation a campaign sends when it's posted (offer,
// draft agreement, its own chat), counted against the plan's limit.
// -----------------------------------------------------------------------
export async function inviteCreatorToCampaign(campaignId: string, creatorId: string): Promise<{ error: string } | { collaborationId: string }> {
  const profile = await getCurrentProfile();
  if (profile.account_type !== "brand" && profile.account_type !== "agency") return { error: "Only brands can invite creators." };
  const supabase = await createClient();

  const { data: campaign } = await supabase
    .from("campaigns")
    .select("id, brand_id, title, status, archived_at, campaign_type, budget, creator_slots, platforms, deliverables, content_requirements, application_deadline, eligibility")
    .eq("id", campaignId)
    .maybeSingle();
  if (!campaign || campaign.brand_id !== profile.id) return { error: "Campaign not found." };

  const [hidden, { data: unlocked }, { data: existing }, { data: applied }, { data: active }] = await Promise.all([
    isCreatorHiddenFromBrands(creatorId),
    supabase.from("creator_unlocks").select("creator_id").eq("brand_id", profile.id).eq("creator_id", creatorId).maybeSingle(),
    supabase.from("collaborations").select("id, stage").eq("campaign_id", campaign.id).eq("creator_id", creatorId),
    supabase.from("campaign_applications").select("id").eq("campaign_id", campaign.id).eq("creator_id", creatorId).maybeSingle(),
    supabase.from("collaborations").select("id, stage").eq("campaign_id", campaign.id),
  ]);
  // lib/campaign-invite-rules.ts: the same rules the tests check.
  const blocked = inviteBlockReason({
    campaign,
    brandId: profile.id,
    creatorHidden: hidden,
    unlocked: !!unlocked,
    creatorStages: (existing ?? []).map((c) => c.stage),
    applied: !!applied,
    campaignStages: (active ?? []).map((c) => c.stage),
  });
  if (blocked) return { error: blocked };

  // The plan's cap first, so nothing is charged for an invite the plan doesn't allow.
  const limit = await checkPlanLimit(profile.id, "brand.campaign_invite");
  if (!limit.ok) return { error: limit.error };
  const gate = await gateActionFeature(profile.id, "brand.campaign_invite");
  if (!gate.ok) return { error: gate.error };

  const isBarter = campaign.campaign_type === "barter";
  const barterOffer = (campaign.eligibility as { barter_offer?: string } | null)?.barter_offer;
  const amount = isBarter ? 0 : Math.round(Number(campaign.budget ?? 0) / Math.max(1, campaign.creator_slots));
  const { data: collab, error } = await supabase
    .from("collaborations")
    .insert({
      campaign_id: campaign.id,
      brand_id: profile.id,
      creator_id: creatorId,
      stage: "invitation",
      amount,
      deadline: campaign.application_deadline ?? null,
      platform: campaign.platforms?.[0] ?? null,
    })
    .select("id")
    .single();
  if (error || !collab) return { error: error?.message ?? "Couldn't send the invitation." };

  await supabase.from("agreements").insert({
    collaboration_id: collab.id,
    amount,
    status: "draft",
    deliverables_text: summarizeContentRequirements(campaign.deliverables ?? [], campaign.content_requirements ?? []) || null,
    ...(isBarter ? { payment_terms: `Barter, no money changes hands.${barterOffer ? ` In exchange: ${barterOffer}` : ""}` } : {}),
  });
  const { data: thread } = await supabase
    .from("chat_threads")
    .insert({ campaign_id: campaign.id, collaboration_id: collab.id, brand_id: profile.id, creator_id: creatorId })
    .select("id")
    .single();
  if (thread) {
    await supabase.from("chat_messages").insert({
      thread_id: thread.id,
      sender_id: null,
      type: "system",
      body: `${profile.business_name || profile.full_name || "The brand"} invited you to "${campaign.title}". Accept, decline or send a counter offer.`,
    });
  }
  await notifyProfile(creatorId, {
    category: "collaboration",
    title: "New campaign invitation",
    sub: `${profile.business_name || profile.full_name || "A brand"} invited you to "${campaign.title}".`,
    link: CREATOR_REQUESTS_LINK,
  });
  revalidatePath("/brand/chat");
  revalidatePath("/creator/chat");
  revalidatePath("/creator/campaigns");
  revalidatePath("/brand/collaborations");
  return { collaborationId: collab.id };
}
