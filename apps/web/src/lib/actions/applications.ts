"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { UNLOCK_CREATOR_CREDITS } from "@brandgills/shared";

export type ActionState = { error?: string; success?: string } | undefined;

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
  await createAdminClient().from("notifications").insert({ profile_id: profileId, category, title, sub, link_route: linkRoute, unread: true });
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
    .select("id, brand_id, title, status")
    .eq("id", campaignId)
    .maybeSingle();
  if (!campaign) return { error: "Campaign not found." };
  if (!["published", "applications_open"].includes(campaign.status)) return { error: "This campaign is no longer accepting applications." };

  const { data: existing } = await supabase
    .from("campaign_applications")
    .select("id")
    .eq("campaign_id", campaignId)
    .eq("creator_id", profile.id)
    .maybeSingle();
  if (existing) return { error: "You've already applied to this campaign." };

  const { error } = await supabase.from("campaign_applications").insert({
    campaign_id: campaignId,
    creator_id: profile.id,
    status: "applied",
    quote: quoteRaw ? Number(quoteRaw) : null,
    notes: notes || null,
  });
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
export async function reviewApplication(applicationId: string, decision: "select" | "reject"): Promise<ActionState> {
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
    .select("id, brand_id, title, budget, creator_slots")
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
    if ((profile.credits ?? 0) < UNLOCK_CREATOR_CREDITS) {
      return { error: `You need ${UNLOCK_CREATOR_CREDITS} credits to work with a new creator — you have ${profile.credits ?? 0}. Top up from Wallet.` };
    }
    const { error: creditError } = await supabase.from("credit_transactions").insert({
      profile_id: profile.id,
      type: "unlock_creator",
      description: "Unlocked via campaign application",
      amount: UNLOCK_CREATOR_CREDITS,
      direction: "debit",
    });
    if (creditError) return { error: creditError.message };
    await supabase.from("creator_unlocks").insert({ brand_id: profile.id, creator_id: application.creator_id });
  }

  const amount = Math.round(Number(campaign.budget ?? 0) / Math.max(1, campaign.creator_slots));
  const { data: collab, error: collabError } = await supabase
    .from("collaborations")
    .insert({
      campaign_id: campaign.id,
      brand_id: profile.id,
      creator_id: application.creator_id,
      stage: "agreement",
      amount,
    })
    .select("id")
    .single();
  if (collabError || !collab) return { error: collabError?.message ?? "Could not start the collaboration." };

  await supabase.from("agreements").insert({
    collaboration_id: collab.id,
    amount,
    status: "draft",
  });
  await supabase.from("chat_threads").insert({ collaboration_id: collab.id, campaign_id: campaign.id, brand_id: profile.id, creator_id: application.creator_id });
  await supabase.from("campaign_applications").update({ status: "selected" }).eq("id", applicationId);

  await notify(
    application.creator_id,
    "campaign",
    "Application approved",
    `You were selected for "${campaign.title}" — review and sign the agreement.`,
    "/creator/agreements",
  );

  revalidateApplications(campaign.id);
  revalidatePath("/brand/collaborations");
  return { success: "Creator approved — collaboration started." };
}
