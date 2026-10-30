"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { getPublicProfilesByIds } from "@/lib/collaboration-data";
import { isEmailProviderConnected, sendEmail } from "@/lib/email";
import { gateActionFeature, getFeatureConfig } from "@/lib/features";
import { filterNetwork, getNetwork } from "@/lib/marketing-audience";
import { checkPlanLimit } from "@/lib/plan-limits";

// Brand → Marketing Automation. A campaign goes to the creators the brand has
// unlocked (optionally narrowed by category and follower tier). E-mail is sent
// through the platform's Resend connection; WhatsApp stays queued until the
// WhatsApp Business API is connected, so nothing is pretended to be delivered.

export interface CampaignInput {
  channel: "email" | "whatsapp";
  templateId: string | null;
  subject: string;
  body: string;
  categories: string[];
  tiers: string[];
  /** E-mail only: send straight away instead of leaving it queued. */
  sendNow: boolean;
}

export type CampaignResult = { ok: true; id: string; recipients: number; status: "queued" | "sent" | "failed"; message: string } | { ok: false; error: string };
export type SendResult = { ok: true; message: string } | { ok: false; error: string };

const strings = (v: unknown, max: number) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string").map((x) => x.slice(0, 80)).slice(0, max) : []);

async function brandProfile() {
  const profile = await getCurrentProfile();
  return profile.account_type === "brand" || profile.account_type === "agency" ? profile : null;
}

/** How many creators in the network match this audience (for the live count in the wizard). */
export async function previewAudience(categories: string[], tiers: string[]): Promise<number> {
  const profile = await brandProfile();
  if (!profile) return 0;
  return filterNetwork(await getNetwork(profile.id), strings(categories, 30), strings(tiers, 6)).length;
}

async function dispatchEmail(brandId: string, brandName: string, campaign: { id: string; subject: string | null; body: string; segment_categories: string[] | null; segment_tiers: string[] | null }): Promise<{ sent: number; failed: number }> {
  const supabase = await createClient();
  // Resolved again at send time: the network can change between queuing and sending.
  const ids = filterNetwork(await getNetwork(brandId), campaign.segment_categories ?? [], campaign.segment_tiers ?? []).map((c) => c.id);
  if (!ids.length) {
    await supabase.from("marketing_campaigns").update({ status: "failed" }).eq("id", campaign.id);
    return { sent: 0, failed: 0 };
  }

  const admin = createAdminClient();
  const profiles = await getPublicProfilesByIds(ids);
  let sent = 0;
  let failed = 0;
  // A few at a time: fast enough for a real network, gentle on the e-mail provider.
  for (let i = 0; i < ids.length; i += 5) {
    await Promise.all(
      ids.slice(i, i + 5).map(async (id) => {
        const { data } = await admin.auth.admin.getUserById(id);
        const email = data?.user?.email;
        if (!email) {
          failed++;
          return;
        }
        const name = profiles.get(id)?.full_name || "there";
        const body = campaign.body.replaceAll("{{creator_name}}", name).replaceAll("{{brand_name}}", brandName);
        const { error } = await sendEmail(email, (campaign.subject ?? "").replaceAll("{{creator_name}}", name).replaceAll("{{brand_name}}", brandName), body, undefined, { sender: "marketing" });
        if (error) failed++;
        else sent++;
      }),
    );
  }

  await supabase
    .from("marketing_campaigns")
    .update({ status: sent > 0 ? "sent" : "failed", sent_at: new Date().toISOString(), recipient_count: sent > 0 ? sent : ids.length })
    .eq("id", campaign.id);
  return { sent, failed };
}

export async function createMarketingCampaign(input: CampaignInput): Promise<CampaignResult> {
  const profile = await brandProfile();
  if (!profile) return { ok: false, error: "Only brands can send marketing campaigns." };

  const channel = input.channel === "whatsapp" ? "whatsapp" : input.channel === "email" ? "email" : null;
  if (!channel) return { ok: false, error: "Unknown campaign channel." };
  const body = String(input.body ?? "").trim().slice(0, 5000);
  if (!body) return { ok: false, error: "Write a message first." };
  const subject = channel === "email" ? String(input.subject ?? "").trim().slice(0, 200) : null;
  if (channel === "email" && !subject) return { ok: false, error: "Add a subject line." };
  const categories = strings(input.categories, 30);
  const tiers = strings(input.tiers, 6);

  const recipients = filterNetwork(await getNetwork(profile.id), categories, tiers).length;
  if (!recipients) return { ok: false, error: "No creators in your network match this audience yet." };

  // The plan's cap on messages per period ("up to 5,000 WhatsApp messages"), counted by recipients.
  const cap = await checkPlanLimit(profile.id, channel === "whatsapp" ? "brand.marketing_whatsapp" : "brand.marketing_email", recipients);
  if (!cap.ok) return { ok: false, error: cap.error };

  // Charged once, when the campaign is queued.
  const gate = await gateActionFeature(profile.id, "brand.marketing_send");
  if (!gate.ok) return { ok: false, error: gate.error };

  const supabase = await createClient();
  const { data: row, error } = await supabase
    .from("marketing_campaigns")
    .insert({
      brand_id: profile.id,
      channel,
      template_id: input.templateId ? String(input.templateId).slice(0, 40) : null,
      subject,
      body,
      segment_categories: categories,
      segment_tiers: tiers,
      recipient_count: recipients,
      status: "queued",
    })
    .select("id")
    .single();
  if (error || !row) return { ok: false, error: error?.message ?? "Couldn't save the campaign." };

  const brandName = profile.business_name || profile.full_name || "our brand";
  let result: CampaignResult;
  if (channel === "email" && input.sendNow && isEmailProviderConnected()) {
    const { sent, failed } = await dispatchEmail(profile.id, brandName, { id: row.id, subject, body, segment_categories: categories, segment_tiers: tiers });
    result =
      sent > 0
        ? { ok: true, id: row.id, recipients: sent, status: "sent", message: `Sent to ${sent} creator${sent === 1 ? "" : "s"}${failed ? ` (${failed} couldn't be reached)` : ""}.` }
        : { ok: true, id: row.id, recipients, status: "failed", message: "Sending failed for every recipient. Check the e-mail provider settings, then send it again from the card." };
  } else if (channel === "email") {
    result = { ok: true, id: row.id, recipients, status: "queued", message: isEmailProviderConnected() ? `Queued for ${recipients} creator${recipients === 1 ? "" : "s"}. Send it from the card whenever you are ready.` : `Queued for ${recipients} creator${recipients === 1 ? "" : "s"}. It will send once an e-mail provider is connected.` };
  } else {
    result = { ok: true, id: row.id, recipients, status: "queued", message: `Queued for ${recipients} creator${recipients === 1 ? "" : "s"}. WhatsApp Business isn't connected yet, so it will go out once it is.` };
  }

  revalidatePath("/brand/marketing");
  return result;
}

/** Sends a queued e-mail campaign (the "Send now" button on the card). */
export async function sendMarketingCampaign(campaignId: string): Promise<SendResult> {
  const profile = await brandProfile();
  if (!profile) return { ok: false, error: "Only brands can send marketing campaigns." };
  if (!isEmailProviderConnected()) return { ok: false, error: "No e-mail provider is connected yet." };
  if ((await getFeatureConfig("brand.marketing_send", profile.id)).mode === "off") return { ok: false, error: "Sending marketing campaigns isn't available on your current plan." };

  const supabase = await createClient();
  const { data: campaign } = await supabase.from("marketing_campaigns").select("id, channel, subject, body, segment_categories, segment_tiers, status").eq("id", String(campaignId)).eq("brand_id", profile.id).maybeSingle();
  if (!campaign) return { ok: false, error: "Campaign not found." };
  if (campaign.channel !== "email") return { ok: false, error: "Only e-mail campaigns can be sent right now. WhatsApp needs the Business API connected." };
  if (campaign.status !== "queued") return { ok: false, error: "This campaign has already been processed." };

  const { sent, failed } = await dispatchEmail(profile.id, profile.business_name || profile.full_name || "our brand", campaign);
  revalidatePath("/brand/marketing");
  if (sent === 0) return { ok: false, error: "Nothing was sent. Either no creators match any more, or e-mail sending failed." };
  return { ok: true, message: `Sent to ${sent} creator${sent === 1 ? "" : "s"}${failed ? ` (${failed} couldn't be reached)` : ""}.` };
}
