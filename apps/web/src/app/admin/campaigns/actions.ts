"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/auth/require-role";
import { logAdminAction } from "@/lib/admin/audit";
import { notifyUser } from "@/lib/admin/notify";
import type { AdminActionState } from "@/components/admin/ActionForm";
import { fromAdmin } from "@/lib/format";
import { fmtForProfile } from "@/lib/profile-currency";

// Moderation overrides an admin can apply to any campaign (§4.5 "Administrator
// — monitor campaigns and resolve platform-related issues").
const ADMIN_STATUSES: Record<string, string> = {
  published: "re-published",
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

  const { error } = await supabase.from("campaigns").update({ status }).eq("id", campaignId);
  if (error) return { error: error.message };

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
