"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/auth/require-role";
import { logAdminAction } from "@/lib/admin/audit";
import { notifyUser } from "@/lib/admin/notify";
import type { AdminActionState } from "@/components/admin/ActionForm";
import { fromAdmin } from "@/lib/format";
import { fmtForProfile } from "@/lib/profile-currency";
import { createAdminClient } from "@/lib/supabase/admin";
import { unusedCampaignFunds } from "@/lib/campaign-funds";
import { redirect } from "next/navigation";

// Moderation overrides an admin can apply to any campaign (§4.5 "Administrator
// — monitor campaigns and resolve platform-related issues").
const ADMIN_STATUSES: Record<string, string> = {
  published: "re-published",
  paused: "paused (hidden from creators)",
  draft: "unpublished (moved back to draft)",
  cancelled: "cancelled",
  archived: "archived",
};

export async function setCampaignStatus(campaignId: string, _prev: AdminActionState, formData: FormData): Promise<AdminActionState> {
  const admin = await requireRole("admin");
  const status = String(formData.get("status") ?? "");
  const reason = String(formData.get("reason") ?? "").trim();
  // Entered in the admin currency (AED); stored in INR.
  const refund = fromAdmin(Number(formData.get("refund_amount") ?? 0));
  if (!ADMIN_STATUSES[status]) return { error: "Choose a status." };
  if ((status === "cancelled" || status === "draft") && !reason) return { error: "Add a reason — it's sent to the brand." };
  if (refund < 0) return { error: "Refund can't be negative." };

  const supabase = await createClient();
  const { data: campaign } = await supabase.from("campaigns").select("id, title, brand_id, status, budget").eq("id", campaignId).single();
  if (!campaign) return { error: "Campaign not found." };
  if (refund > Number(campaign.budget ?? 0)) return { error: "Refund can't exceed the campaign budget." };

  const { error } = await supabase
    .from("campaigns")
    .update(status === "paused" ? { status, paused_from: campaign.status } : { status })
    .eq("id", campaignId);
  if (error) return { error: /paused/.test(error.message) ? "Pausing needs migration 0093_pause_and_draft.sql. Run it in Supabase, then try again." : error.message };

  if (refund > 0) {
    const { error: refundError } = await supabase.from("wallet_transactions").insert({
      profile_id: campaign.brand_id,
      type: "refund",
      description: `Refund for campaign "${campaign.title}"${reason ? ` — ${reason}` : ""}`,
      amount: refund,
      direction: "credit",
    });
    if (refundError) return { error: `Status changed, but the refund failed: ${refundError.message}` };
  }

  await logAdminAction(admin.id, `campaign.${status}`, {
    targetUserId: campaign.brand_id,
    entityType: "campaign",
    entityId: campaignId,
    notes: reason || null,
    metadata: { from: campaign.status, to: status, refund },
  });
  await notifyUser(campaign.brand_id, {
    category: "campaign",
    title: `Your campaign "${campaign.title}" was ${ADMIN_STATUSES[status]}`,
    sub: [reason, refund > 0 ? `${await fmtForProfile(campaign.brand_id, refund)} refunded to your wallet.` : ""].filter(Boolean).join(" "),
    link: `/brand/campaigns/${campaignId}`,
    emailSubject: `BrandGills: campaign "${campaign.title}" ${ADMIN_STATUSES[status]}`,
  });

  revalidatePath("/admin/campaigns");
  revalidatePath(`/admin/campaigns/${campaignId}`);
  return { success: `Campaign ${ADMIN_STATUSES[status]}.` };
}

// Deletes a campaign that no collaboration has started from. Its applications
// go with it; secured budget nobody used goes back to the brand's wallet.
export async function adminDeleteCampaign(campaignId: string, _prev: AdminActionState, formData: FormData): Promise<AdminActionState> {
  const admin = await requireRole("admin");
  const reason = String(formData.get("reason") ?? "").trim();
  if (!reason) return { error: "Add a reason — it's sent to the brand." };
  const db = createAdminClient();
  const { data: campaign } = await db.from("campaigns").select("id, title, brand_id, status").eq("id", campaignId).maybeSingle();
  if (!campaign) return { error: "Campaign not found." };
  const { count } = await db.from("collaborations").select("id", { count: "exact", head: true }).eq("campaign_id", campaignId);
  if (count) return { error: `This campaign has ${count} collaboration${count === 1 ? "" : "s"}, so it can't be deleted. Cancel or archive it instead.` };
  // Work out the unused money first: deleting the campaign unlinks its ledger rows.
  const amount = await unusedCampaignFunds(campaignId, campaign.brand_id);
  const { error } = await db.from("campaigns").delete().eq("id", campaignId);
  if (error) return { error: error.message };
  if (amount > 0) {
    const { error: refundError } = await db
      .from("wallet_transactions")
      .insert({ profile_id: campaign.brand_id, type: "campaign_escrow_refund", description: `Unused funds returned: campaign "${campaign.title}" was deleted by BrandGills`, amount, direction: "credit" });
    if (refundError) console.error(`adminDeleteCampaign: refund of ${amount} for campaign ${campaignId} failed:`, refundError.message);
  }
  await logAdminAction(admin.id, "campaign.delete", { targetUserId: campaign.brand_id, entityType: "campaign", entityId: campaignId, notes: reason, metadata: { title: campaign.title, from: campaign.status, refund: amount } });
  await notifyUser(campaign.brand_id, {
    category: "campaign",
    title: `Your campaign "${campaign.title}" was removed`,
    sub: [reason, amount > 0 ? `${await fmtForProfile(campaign.brand_id, amount)} of secured funds went back to your wallet.` : ""].filter(Boolean).join(" "),
    link: "/brand/campaigns",
    emailSubject: `BrandGills: campaign "${campaign.title}" removed`,
  });
  revalidatePath("/admin/campaigns");
  redirect("/admin/campaigns");
}
