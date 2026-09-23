"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireRole } from "@/lib/auth/require-role";
import { logAdminAction } from "@/lib/admin/audit";
import { notifyUser } from "@/lib/admin/notify";
import { fmtForProfile } from "@/lib/profile-currency";

export async function markWithdrawalPaid(id: string, formData: FormData) {
  const admin = await requireRole("admin");
  const supabase = await createClient();
  const reference = String(formData.get("reference") ?? "").trim();

  const { data: request } = await supabase.from("withdrawal_requests").select("creator_id, amount, status").eq("id", id).single();
  if (!request || request.status !== "pending") return;

  const { error } = await supabase
    .from("withdrawal_requests")
    .update({ status: "paid", processed_at: new Date().toISOString(), admin_note: reference ? `Ref: ${reference}` : null })
    .eq("id", id);
  if (error) return;

  await logAdminAction(admin.id, "payout.paid", {
    targetUserId: request.creator_id,
    entityType: "withdrawal_request",
    entityId: id,
    notes: reference || null,
    metadata: { amount: request.amount },
  });
  await notifyUser(request.creator_id, {
    category: "payment",
    title: "Your withdrawal has been paid",
    sub: `${await fmtForProfile(request.creator_id, Number(request.amount))} was sent to your payout account.${reference ? ` Reference: ${reference}` : ""}`,
    link: "/creator/wallet",
    emailSubject: "BrandGills: your withdrawal has been paid",
  });
  revalidatePath("/admin/withdrawals");
}

// Rejecting refunds the reserved amount back to the creator's wallet — the
// original request debited it immediately on submission.
export async function rejectWithdrawal(id: string, formData: FormData) {
  const admin = await requireRole("admin");
  const supabase = await createClient();
  const note = String(formData.get("admin_note") ?? "").trim();

  const { data: request } = await supabase.from("withdrawal_requests").select("creator_id, amount, status").eq("id", id).single();
  if (!request || request.status !== "pending") return;

  await supabase
    .from("withdrawal_requests")
    .update({ status: "rejected", admin_note: note || null, processed_at: new Date().toISOString() })
    .eq("id", id);

  await createAdminClient().from("wallet_transactions").insert({
    profile_id: request.creator_id,
    type: "withdrawal_reversal",
    description: "Withdrawal request rejected — amount refunded",
    amount: request.amount,
    direction: "credit",
  });

  await logAdminAction(admin.id, "payout.rejected", {
    targetUserId: request.creator_id,
    entityType: "withdrawal_request",
    entityId: id,
    notes: note || null,
    metadata: { amount: request.amount },
  });
  await notifyUser(request.creator_id, {
    category: "payment",
    title: "Your withdrawal request was declined",
    sub: `${note || "Please check your payout details."} The amount has been returned to your wallet.`,
    link: "/creator/wallet",
    emailSubject: "BrandGills: withdrawal request declined",
  });

  revalidatePath("/admin/withdrawals");
}
