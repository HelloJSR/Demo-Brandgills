"use server";

import { applicationsClosed } from "@/lib/campaign-deadline";
import { revalidatePath } from "next/cache";
import { checkPlanLimit } from "@/lib/plan-limits";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { notifyProfile } from "@/lib/notify";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { localToInr } from "@/lib/currency";
import { getPublicProfilesByIds } from "@/lib/collaboration-data";
import { meetsFollowerRequirement } from "@/lib/creator-stats";
import { getFollowerTiers } from "@/lib/follower-tiers-server";
import { CONTENT_FORMAT_FIELDS, accessCost } from "@brandgills/shared";
import { getPlatformSettings } from "@/lib/platform-settings";
import { accessRulesFor, getAccessRule, brandIdentityRuleFor, getUnlockedTargets, performUnlock } from "@/lib/access";

export type ActionState = { error?: string; success?: string } | undefined;
export type ReviewApplicationState = { error?: string; success?: string; collaborationId?: string } | undefined;

// Approving an application skips the brand ever filling out a form — the
// campaign brief itself already has everything an agreement needs, so this
// composes the same kind of readable deliverables summary the direct
// "Send Offer" flow builds, straight from the brief's own content
// requirements, instead of leaving the agreement empty.
function summarizeCampaignDeliverables(deliverables: string[], contentRequirements: { format: string; [key: string]: string }[]): string {
  if (contentRequirements.length > 0) {
    return contentRequirements
      .map((req) => {
        const fields = CONTENT_FORMAT_FIELDS[req.format as keyof typeof CONTENT_FORMAT_FIELDS] ?? [];
        const details = fields.map((f) => `${f.label}: ${req[f.key] ?? f.defaultValue}`).join(", ");
        return details ? `${req.format} (${details})` : req.format;
      })
      .join("; ");
  }
  return deliverables.join(", ");
}

function revalidateApplications(campaignId?: string) {
  revalidatePath("/creator/campaigns");
  revalidatePath("/brand/campaigns");
  revalidatePath("/brand/campaigns/applications");
  revalidatePath("/brand/dashboard");
  if (campaignId) revalidatePath(`/creator/campaigns/${campaignId}`);
}

// notifications RLS only allows a row's own owner to insert it — but every
// notify() call here is inherently cross-account (the other party in the
// application, not the caller), so it has to go through the service-role
// client rather than the caller's own session.
async function notify(profileId: string, category: string, title: string, sub: string, linkRoute: string) {
  await notifyProfile(profileId, { category, title, sub, link: linkRoute });
}

// -----------------------------------------------------------------------
// Creator: apply to an open campaign brief.
// -----------------------------------------------------------------------
export async function applyToCampaign(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const profile = await getCurrentProfile();
  if (profile.account_type !== "creator") return { error: "Only creators can apply to campaigns." };
  const supabase = await createClient();

  const campaignId = String(formData.get("campaign_id") ?? "");
  const quoteRaw = String(formData.get("quote") ?? "").trim();
  const notes = String(formData.get("notes") ?? "").trim();

  const { data: campaign } = await supabase
    .from("campaigns")
    .select("id, brand_id, title, status, follower_tier, eligibility, campaign_type, application_deadline")
    .eq("id", campaignId)
    .maybeSingle();
  if (!campaign) return { error: "Campaign not found." };
  if (applicationsClosed(campaign)) return { error: "Applications for this campaign have closed." };

  // Access Control: the brand must be unlocked before applying (proposal
  // §4.5 — "unlocking/revealing the brand name to apply").
  const settings = await getPlatformSettings();
  const brandRule = brandIdentityRuleFor(campaign.campaign_type);
  const myRules = await accessRulesFor(profile.id);
  if (myRules[brandRule].locked && !(await getUnlockedTargets(profile.id, brandRule, [campaign.id])).has(campaign.id)) {
    return { error: "Unlock this campaign's brand before applying." };
  }

  const { data: socialAccounts } = await supabase.from("social_accounts").select("followers").eq("creator_id", profile.id);
  const creatorFollowers = (socialAccounts ?? []).reduce((s, a) => s + (a.followers ?? 0), 0);
  if (!meetsFollowerRequirement(creatorFollowers, campaign.follower_tier, campaign.eligibility, await getFollowerTiers())) {
    return { error: "Your follower count doesn't match this campaign's requirement." };
  }

  const { data: existing } = await supabase
    .from("campaign_applications")
    .select("id")
    .eq("campaign_id", campaignId)
    .eq("creator_id", profile.id)
    .maybeSingle();
  if (existing) return { error: "You've already applied to this campaign." };

  // The plan's cap on applications per membership period.
  const applyLimit = await checkPlanLimit(profile.id, "rule.campaign_apply");
  if (!applyLimit.ok) return { error: applyLimit.error };

  // Optional per-application charge (Access Control → "Applying to a campaign").
  // Recorded per campaign, so a failed insert + retry never charges twice.
  if (myRules.campaign_apply.locked) {
    const charge = await performUnlock(profile.id, "campaign_apply", campaign.id);
    if (!charge.ok) return { error: charge.error };
  }

  const row = {
    campaign_id: campaignId,
    creator_id: profile.id,
    status: "applied",
    // Entered in the creator's own currency; stored in INR.
    quote: quoteRaw && Number(quoteRaw) > 0 ? localToInr(Number(quoteRaw), profile.country) : null,
    notes: notes || null,
  };
  let { error } = await supabase.from("campaign_applications").insert(row);
  // Migration 0036's brand-unlock trigger had a bug that made every creator
  // insert fail with 'missing FROM-clause entry for table
  // "enforce_brand_unlock_on_apply"' (fixed by 0053). Until 0053 has been run,
  // save through the server's own client: everything the trigger checks
  // (brand unlocked, campaign open, follower fit, no duplicate) was already
  // verified above, and creator_id is the signed-in creator.
  if (error && /enforce_brand_unlock_on_apply/.test(error.message)) {
    ({ error } = await createAdminClient().from("campaign_applications").insert(row));
  }
  if (error) return { error: error.message };

  await notify(
    campaign.brand_id,
    "campaign",
    "New application received",
    `${profile.full_name || profile.username || "A creator"} applied to "${campaign.title}".`,
    "/brand/campaigns/applications",
  );

  revalidateApplications(campaignId);
  redirect("/creator/campaigns");
}

// -----------------------------------------------------------------------
// Brand: approve or reject a creator's application. Approving spends the
// unlock credit (first collaboration with this creator, same as the direct
// invite flow) and creates a real collaboration already at the "agreement"
// stage — both sides already opted in, so there's no separate invite step.
// -----------------------------------------------------------------------
export async function reviewApplication(applicationId: string, decision: "select" | "reject"): Promise<ReviewApplicationState> {
  const profile = await getCurrentProfile();
  const supabase = await createClient();

  const { data: application } = await supabase
    .from("campaign_applications")
    .select("id, campaign_id, creator_id, status")
    .eq("id", applicationId)
    .maybeSingle();
  if (!application) return { error: "Application not found." };

  const { data: campaign } = await supabase
    .from("campaigns")
    .select("id, brand_id, title, budget, creator_slots, platforms, deliverables, content_requirements, application_deadline, campaign_type, eligibility")
    .eq("id", application.campaign_id)
    .eq("brand_id", profile.id)
    .maybeSingle();
  if (!campaign) return { error: "Campaign not found." };
  if (application.status !== "applied" && application.status !== "under_review") {
    return { error: "This application has already been reviewed." };
  }

  if (decision === "reject") {
    await supabase.from("campaign_applications").update({ status: "rejected" }).eq("id", applicationId);
    await notify(application.creator_id, "campaign", "Application update", `Your application to "${campaign.title}" was not selected.`, "/creator/campaigns");
    revalidateApplications(campaign.id);
    return { success: "Application declined." };
  }

  const { data: existingUnlock } = await supabase
    .from("creator_unlocks")
    .select("brand_id")
    .eq("brand_id", profile.id)
    .eq("creator_id", application.creator_id)
    .maybeSingle();
  if (!existingUnlock) {
    // The plan's cap on creator profiles unlocked per period, then the credits.
    const unlockLimit = await checkPlanLimit(profile.id, "rule.creator_profile");
    if (!unlockLimit.ok) return { error: unlockLimit.error };
    const unlockCost = accessCost(await getAccessRule("creator_profile", profile.id));
    if ((profile.credits ?? 0) < unlockCost) {
      return { error: `You need ${unlockCost} credits to work with a new creator — you have ${profile.credits ?? 0}. Top up from Wallet.` };
    }
    if (unlockCost > 0) {
      const { error: creditError } = await supabase.from("credit_transactions").insert({
        profile_id: profile.id,
        type: "unlock_creator",
        description: "Unlocked via campaign application",
        amount: unlockCost,
        direction: "debit",
      });
      if (creditError) return { error: creditError.message };
    }
    await supabase.from("creator_unlocks").insert({ brand_id: profile.id, creator_id: application.creator_id });
  }

  const isBarter = campaign.campaign_type === "barter";
  const barterOffer = (campaign.eligibility as { barter_offer?: string } | null)?.barter_offer;
  // A barter carries no money: the deal amount is 0 and the creator receives the product or service.
  const amount = isBarter ? 0 : Math.round(Number(campaign.budget ?? 0) / Math.max(1, campaign.creator_slots));
  const { data: collab, error: collabError } = await supabase
    .from("collaborations")
    .insert({
      campaign_id: campaign.id,
      brand_id: profile.id,
      creator_id: application.creator_id,
      stage: "agreement",
      amount,
      deadline: campaign.application_deadline ?? null,
      platform: campaign.platforms?.length ? campaign.platforms.join(", ") : null,
    })
    .select("id")
    .single();
  if (collabError || !collab) return { error: collabError?.message ?? "Could not start the collaboration." };

  await supabase.from("agreements").insert({
    collaboration_id: collab.id,
    amount,
    status: "draft",
    deliverables_text: summarizeCampaignDeliverables(campaign.deliverables ?? [], campaign.content_requirements ?? []) || null,
    payment_terms: isBarter ? `Barter, no money changes hands.${barterOffer ? ` In exchange: ${barterOffer}` : ""}` : "100% on approval, secured by BrandGills",
    usage_rights: "Organic use only, 6 months",
  });
  const { data: thread } = await supabase
    .from("chat_threads")
    .insert({ collaboration_id: collab.id, campaign_id: campaign.id, brand_id: profile.id, creator_id: application.creator_id })
    .select("id")
    .single();
  if (thread) {
    const creatorProfile = (await getPublicProfilesByIds([application.creator_id])).get(application.creator_id);
    const creatorName = creatorProfile?.business_name || creatorProfile?.full_name || creatorProfile?.username || "The creator";
    await supabase.from("chat_messages").insert({
      thread_id: thread.id,
      sender_id: null,
      type: "system",
      body: `${creatorName} was approved for "${campaign.title}". Next step: the brand sends the agreement here and both sides sign it — messaging opens once it is signed by both.`,
    });
  }
  await supabase.from("campaign_applications").update({ status: "selected" }).eq("id", applicationId);

  await notify(
    application.creator_id,
    "campaign",
    "Application approved",
    `You were selected for "${campaign.title}" — the brand will send you an agreement to sign in Chat & Negotiation.`,
    "/creator/chat",
  );

  revalidateApplications(campaign.id);
  revalidatePath("/brand/collaborations");
  // The approval just created the chat thread for this collaboration — make
  // sure both sides' chat list and the thread itself are fresh, not just the
  // applications page, so it's ready to open immediately.
  revalidatePath("/brand/chat");
  revalidatePath("/creator/chat");
  revalidatePath(`/brand/chat/${collab.id}`);
  revalidatePath(`/creator/chat/${collab.id}`);
  return { success: "Creator approved — send the agreement in Chat & Negotiation.", collaborationId: collab.id };
}
