"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/auth/require-role";
import { logAdminAction } from "@/lib/admin/audit";
import { notifyUser } from "@/lib/admin/notify";
import { commissionPctFor, getPlatformSettings, platformFeeFor } from "@/lib/platform-settings";
import { refundBrandFee } from "@/lib/brand-fee";
import type { AdminActionState } from "@/components/admin/ActionForm";
import { fmtAdmin } from "@/lib/format";
import { fmtForProfile } from "@/lib/profile-currency";

// Dispute-resolution tools for a single collaboration (§4.7 "Administrator —
// monitor collaboration activities and resolve disputes"; §4.11 refunds).

const PAID_OUT_STAGES = ["payment", "completion", "rating"];
const ESCROW_HELD_STAGES = ["escrow_funded", "content_creation", "content_submission", "review", "revision", "approval"];

async function loadCollab(id: string) {
  const supabase = await createClient();
  const { data } = await supabase
    .from("collaborations")
    .select("id, brand_id, creator_id, stage, amount, campaign_id, campaigns(campaign_type, title)")
    .eq("id", id)
    .single();
  return data as
    | {
        id: string;
        brand_id: string;
        creator_id: string;
        stage: string;
        amount: number | null;
        campaign_id: string | null;
        campaigns: { campaign_type: string; title: string } | null;
      }
    | null;
}

function revalidateCollab(id: string) {
  revalidatePath("/admin/collaborations");
  revalidatePath(`/admin/collaborations/${id}`);
}

export async function cancelCollaboration(id: string, _prev: AdminActionState, formData: FormData): Promise<AdminActionState> {
  const admin = await requireRole("admin");
  const reason = String(formData.get("reason") ?? "").trim();
  const refundEscrow = formData.get("refund_escrow") === "on";
  if (!reason) return { error: "A reason is required — both parties are notified." };

  const collab = await loadCollab(id);
  if (!collab) return { error: "Collaboration not found." };
  if (collab.stage === "cancelled" || PAID_OUT_STAGES.includes(collab.stage)) return { error: "This collaboration is already closed." };

  const supabase = await createClient();
  const amount = Number(collab.amount ?? 0);
  const escrowHeld = ESCROW_HELD_STAGES.includes(collab.stage);

  if (refundEscrow && escrowHeld && amount > 0) {
    const { error } = await supabase.from("wallet_transactions").insert({
      profile_id: collab.brand_id,
      type: "escrow_refund",
      description: `Secured funds refunded — collaboration cancelled by BrandGills (${reason})`,
      amount,
      direction: "credit",
      collaboration_id: id,
    });
    if (error) return { error: error.message };
    await refundBrandFee(id, collab.brand_id, "collaboration cancelled by BrandGills");
  }

  const { error } = await supabase.from("collaborations").update({ stage: "cancelled" }).eq("id", id);
  if (error) return { error: error.message };
  await supabase.from("chat_threads").update({ locked: true }).eq("collaboration_id", id);

  await logAdminAction(admin.id, "collaboration.cancel", {
    targetUserId: collab.brand_id,
    entityType: "collaboration",
    entityId: id,
    notes: reason,
    metadata: { from: collab.stage, escrow_refunded: refundEscrow && escrowHeld ? amount : 0 },
  });
  const sub = `${reason}${refundEscrow && escrowHeld && amount > 0 ? " The secured funds have been returned to the brand's wallet." : ""}`;
  await Promise.all([
    notifyUser(collab.brand_id, { category: "collaboration", title: "A collaboration was cancelled by BrandGills", sub, link: `/brand/collaborations/${id}` }),
    notifyUser(collab.creator_id, { category: "collaboration", title: "A collaboration was cancelled by BrandGills", sub: reason, link: `/creator/collaborations/${id}` }),
  ]);

  revalidateCollab(id);
  return { success: "Collaboration cancelled." };
}

// Admin-side payout release, for disputes where the brand won't release an
// approved (or admin-judged complete) collaboration. Same commission rules
// as the brand's own release.
export async function adminReleasePayout(id: string, _prev: AdminActionState, formData: FormData): Promise<AdminActionState> {
  const admin = await requireRole("admin");
  const note = String(formData.get("note") ?? "").trim();
  if (!note) return { error: "Record why BrandGills is releasing this payout." };

  const collab = await loadCollab(id);
  if (!collab) return { error: "Collaboration not found." };
  if (!ESCROW_HELD_STAGES.includes(collab.stage)) return { error: "Payout can only be released while the funds are secured." };

  const settings = await getPlatformSettings();
  const pct = commissionPctFor(settings, collab.campaigns?.campaign_type);
  const amount = Number(collab.amount ?? 0);
  const fee = platformFeeFor(amount, pct);
  const payout = Math.round((amount - fee) * 100) / 100;

  const supabase = await createClient();
  const { error } = await supabase.from("wallet_transactions").insert({
    profile_id: collab.creator_id,
    type: "collaboration_payout",
    description: `Payout released by BrandGills (${pct}% platform fee deducted)`,
    amount: payout,
    direction: "credit",
    collaboration_id: id,
    platform_fee: fee,
  });
  if (error) return { error: error.message };
  await supabase.from("collaborations").update({ stage: "completion" }).eq("id", id);

  await logAdminAction(admin.id, "collaboration.release_payout", {
    targetUserId: collab.creator_id,
    entityType: "collaboration",
    entityId: id,
    notes: note,
    metadata: { amount, fee, payout, pct },
  });
  await Promise.all([
    notifyUser(collab.creator_id, { category: "payment", title: "Payout released", sub: `${await fmtForProfile(collab.creator_id, payout)} was added to your wallet.`, link: "/creator/wallet" }),
    notifyUser(collab.brand_id, { category: "collaboration", title: "BrandGills released a collaboration payout", sub: note, link: `/brand/collaborations/${id}` }),
  ]);

  revalidateCollab(id);
  return { success: `Released ${fmtAdmin(payout)} to the creator.` };
}

export async function postAdminChatNote(id: string, _prev: AdminActionState, formData: FormData): Promise<AdminActionState> {
  const admin = await requireRole("admin");
  const body = String(formData.get("body") ?? "").trim();
  if (!body) return { error: "Write a message." };

  const supabase = await createClient();
  const { data: thread } = await supabase.from("chat_threads").select("id").eq("collaboration_id", id).maybeSingle();
  if (!thread) return { error: "This collaboration has no chat thread yet." };

  const { error } = await supabase.from("chat_messages").insert({
    thread_id: thread.id,
    sender_id: admin.id,
    type: "system",
    body: `BrandGills Support: ${body}`,
  });
  if (error) return { error: error.message };

  await logAdminAction(admin.id, "collaboration.chat_note", { entityType: "collaboration", entityId: id, notes: body });
  revalidateCollab(id);
  return { success: "Note posted to the chat." };
}

export async function setChatLock(id: string, locked: boolean, _prev: AdminActionState, _formData: FormData): Promise<AdminActionState> {
  const admin = await requireRole("admin");
  const supabase = await createClient();
  const { error } = await supabase.from("chat_threads").update({ locked }).eq("collaboration_id", id);
  if (error) return { error: error.message };
  await logAdminAction(admin.id, locked ? "collaboration.chat_lock" : "collaboration.chat_unlock", { entityType: "collaboration", entityId: id });
  revalidateCollab(id);
  return { success: locked ? "Chat locked." : "Chat unlocked." };
}
