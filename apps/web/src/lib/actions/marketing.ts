"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { getPublicProfilesByIds } from "@/lib/collaboration-data";
import { tierForFollowers } from "@/lib/creator-stats";
import { isEmailProviderConnected, sendEmail } from "@/lib/email";
import { gateActionFeature, getFeatureConfig } from "@/lib/features";

export type ActionState = { error?: string; success?: string } | undefined;

/** Real recipient count for a segment: the brand's own unlocked-creator
 *  network, narrowed by category (profiles.category) and follower tier
 *  (summed from social_accounts) when either filter is set. Uses the
 *  admin client the same way getPublicProfilesByIds does — a brand has no
 *  direct RLS read access to another user's profile/social rows, but is
 *  allowed to resolve this for creators it has already unlocked. */
async function resolveRecipientIds(brandId: string, categories: string[], tiers: string[]): Promise<string[]> {
  const supabase = await createClient();
  const { data: unlocks } = await supabase.from("creator_unlocks").select("creator_id").eq("brand_id", brandId);
  const creatorIds = (unlocks ?? []).map((u) => u.creator_id);
  if (!creatorIds.length) return [];

  let filtered = creatorIds;

  if (categories.length) {
    const profilesById = await getPublicProfilesByIds(creatorIds);
    filtered = filtered.filter((id) => {
      const category = profilesById.get(id)?.category;
      return !!category && categories.includes(category);
    });
  }

  if (tiers.length && filtered.length) {
    const admin = createAdminClient();
    const { data: socialRows } = await admin.from("social_accounts").select("creator_id, followers").in("creator_id", filtered);
    const followersByCreator = new Map<string, number>();
    for (const row of socialRows ?? []) {
      followersByCreator.set(row.creator_id, (followersByCreator.get(row.creator_id) ?? 0) + row.followers);
    }
    filtered = filtered.filter((id) => tiers.includes(tierForFollowers(followersByCreator.get(id) ?? 0)));
  }

  return filtered;
}

// -----------------------------------------------------------------------
// Brand only: compose + "send" a WhatsApp/email broadcast. No provider is
// connected (no WhatsApp Business API, no email service), so this can't
// actually dispatch anything yet — it queues a real campaign row with a
// real resolved audience, which is the part that previously didn't exist
// at all (the panel was pure client-side state that vanished on refresh).
// -----------------------------------------------------------------------
export async function queueMarketingCampaign(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const profile = await getCurrentProfile();
  if (profile.account_type !== "brand" && profile.account_type !== "agency") return { error: "Only brands can send marketing campaigns." };
  const supabase = await createClient();

  const channel = String(formData.get("channel") ?? "");
  if (channel !== "email" && channel !== "whatsapp") return { error: "Unknown campaign channel." };
  const body = String(formData.get("body") ?? "").trim();
  if (!body) return { error: "Write a message first." };
  const subject = channel === "email" ? String(formData.get("subject") ?? "").trim() : null;
  if (channel === "email" && !subject) return { error: "Add a subject line." };
  const templateId = String(formData.get("template_id") ?? "").trim() || null;
  const segmentCategories = formData.getAll("segment_categories").map(String);
  const segmentTiers = formData.getAll("segment_tiers").map(String);

  const recipientIds = await resolveRecipientIds(profile.id, segmentCategories, segmentTiers);
  if (!recipientIds.length) return { error: "No creators in your unlocked network match this segment yet." };

  // Charged once, when the campaign is queued; sending a queued e-mail campaign is only blocked if the function is off.
  const gate = await gateActionFeature(profile.id, "brand.marketing_send");
  if (!gate.ok) return { error: gate.error };

  const { error } = await supabase.from("marketing_campaigns").insert({
    brand_id: profile.id,
    channel,
    template_id: templateId,
    subject,
    body,
    segment_categories: segmentCategories,
    segment_tiers: segmentTiers,
    recipient_count: recipientIds.length,
    status: "queued",
  });
  if (error) return { error: error.message };

  revalidatePath("/brand/marketing");
  const readyToSend = channel === "email" && isEmailProviderConnected();
  const waitingOn = readyToSend ? null : channel === "email" ? "an email provider" : "WhatsApp Business";
  return {
    success: `Queued for ${recipientIds.length} creator${recipientIds.length === 1 ? "" : "s"} — ${readyToSend ? "click Send Now below to deliver it." : `will send once ${waitingOn} is connected.`}`,
  };
}

// -----------------------------------------------------------------------
// Brand only: actually dispatch a queued email campaign via the
// platform's Resend connection. Only reachable once
// isEmailProviderConnected() is true (the button that calls this stays
// hidden otherwise); re-resolves the segment at send time (the brand's
// unlocked network can change between queuing and sending) rather than
// trusting the count recorded when it was queued.
// -----------------------------------------------------------------------
export async function sendMarketingCampaign(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const profile = await getCurrentProfile();
  if (!isEmailProviderConnected()) return { error: "No email provider is connected yet." };
  if ((await getFeatureConfig("brand.marketing_send", profile.id)).mode === "off") return { error: "Sending marketing campaigns isn't available on your current plan." };

  const campaignId = String(formData.get("campaign_id") ?? "");
  const supabase = await createClient();
  const { data: campaign } = await supabase
    .from("marketing_campaigns")
    .select("id, channel, subject, body, segment_categories, segment_tiers, status")
    .eq("id", campaignId)
    .eq("brand_id", profile.id)
    .maybeSingle();
  if (!campaign) return { error: "Campaign not found." };
  if (campaign.channel !== "email") return { error: "Only email campaigns can be sent right now — WhatsApp still needs the Business API connected." };
  if (campaign.status !== "queued") return { error: "This campaign has already been processed." };

  const recipientIds = await resolveRecipientIds(profile.id, campaign.segment_categories ?? [], campaign.segment_tiers ?? []);
  if (!recipientIds.length) {
    await supabase.from("marketing_campaigns").update({ status: "failed" }).eq("id", campaignId);
    revalidatePath("/brand/marketing");
    return { error: "No matching creators left in your network to send to." };
  }

  const admin = createAdminClient();
  const profilesById = await getPublicProfilesByIds(recipientIds);

  let sentCount = 0;
  let failedCount = 0;
  for (const creatorId of recipientIds) {
    // eslint-disable-next-line no-await-in-loop
    const { data: userData } = await admin.auth.admin.getUserById(creatorId);
    const email = userData?.user?.email;
    if (!email) {
      failedCount++;
      continue;
    }
    const name = profilesById.get(creatorId)?.full_name || "there";
    const personalizedBody = campaign.body.replaceAll("{{creator_name}}", name);
    // eslint-disable-next-line no-await-in-loop
    const { error } = await sendEmail(email, campaign.subject ?? "", personalizedBody);
    if (error) failedCount++;
    else sentCount++;
  }

  await supabase
    .from("marketing_campaigns")
    .update({ status: sentCount > 0 ? "sent" : "failed", sent_at: new Date().toISOString() })
    .eq("id", campaignId);
  revalidatePath("/brand/marketing");

  if (sentCount === 0) return { error: "Sending failed for every recipient — check the Resend configuration." };
  return { success: `Sent to ${sentCount} creator${sentCount === 1 ? "" : "s"}${failedCount ? ` (${failedCount} failed — missing/invalid email)` : ""}.` };
}

// -----------------------------------------------------------------------
// Brand only: the "Automatically notify matching creators..." toggle —
// previously local state only ("a preview of the setting"), now a real
// per-channel preference saved on the brand's profile.
// -----------------------------------------------------------------------
export async function setMarketingAutoNotify(channel: "email" | "whatsapp", enabled: boolean): Promise<void> {
  const profile = await getCurrentProfile();
  if (profile.account_type !== "brand" && profile.account_type !== "agency") return;
  const supabase = await createClient();
  const column = channel === "email" ? "auto_notify_email" : "auto_notify_whatsapp";
  await supabase.from("brand_profiles").update({ [column]: enabled }).eq("profile_id", profile.id);
  revalidatePath("/brand/marketing");
}
