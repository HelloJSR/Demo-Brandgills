"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireRole } from "@/lib/auth/require-role";
import { logAdminAction } from "@/lib/admin/audit";
import { notifyUser } from "@/lib/admin/notify";
import { fmtForProfile } from "@/lib/profile-currency";
import { getPlatformSettings, withdrawalFeeFor } from "@/lib/platform-settings";

export async function markWithdrawalPaid(id: string, formData: FormData) {
  const admin = await requireRole("admin");
  const supabase = await createClient();
  const reference = String(formData.get("reference") ?? "").trim();

  const { data: request } = await supabase.from("withdrawal_requests").select("*").eq("id", id).single();
  if (!request || request.status !== "pending") return;

  // The fee was fixed when the creator requested (so they saw it up front).
  // Requests made before migration 0057 carry none — work it out now.
  const stored = request.platform_fee != null && request.net_amount != null;
  const fee = stored ? Number(request.platform_fee) : withdrawalFeeFor(await getPlatformSettings(), Number(request.amount));
  const net = stored ? Number(request.net_amount) : Math.round((Number(request.amount) - fee) * 100) / 100;

  const { error } = await supabase
    .from("withdrawal_requests")
    .update({ status: "paid", processed_at: new Date().toISOString(), admin_note: reference ? `Ref: ${reference}` : null })
    .eq("id", id);
  if (error) return;

  // Record the approval on the ledger: the fee is stamped on the reserved
  // withdrawal row, so Transactions can total platform earnings from it.
  const ledger = createAdminClient();
  const note = fee > 0 ? `Withdrawal paid — platform fee ${fee} deducted, ${net} sent` : "Withdrawal paid";
  if (request.wallet_transaction_id) {
    await ledger.from("wallet_transactions").update({ platform_fee: fee, description: note }).eq("id", request.wallet_transaction_id);
  }
  // Older requests also have the fee/net recorded now, if the columns exist.
  if (!stored) await supabase.from("withdrawal_requests").update({ platform_fee: fee, net_amount: net }).eq("id", id);

  await logAdminAction(admin.id, "payout.paid", {
    targetUserId: request.creator_id,
    entityType: "withdrawal_request",
    entityId: id,
    notes: reference || null,
    metadata: { amount: request.amount, platform_fee: fee, net_amount: net },
  });
  await notifyUser(request.creator_id, {
    category: "payment",
    title: "Your withdrawal has been paid",
    sub: `${await fmtForProfile(request.creator_id, net)} was sent to your payout account${fee > 0 ? ` (${await fmtForProfile(request.creator_id, fee)} platform fee deducted from ${await fmtForProfile(request.creator_id, Number(request.amount))})` : ""}.${reference ? ` Reference: ${reference}` : ""}`,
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

// -----------------------------------------------------------------------
// Sales team payout requests (Sales portal → Commissions → Request payout).
// Paying marks every commission in the request paid; declining frees them so
// the member can ask again.
// -----------------------------------------------------------------------
export async function markSalesPayoutPaid(id: string, formData: FormData) {
  const admin = await requireRole("admin");
  const reference = String(formData.get("reference") ?? "").trim();
  const db = createAdminClient();

  const { data: request } = await db.from("sales_payout_requests").select("id, sales_id, amount, net_amount, platform_fee, status").eq("id", id).maybeSingle();
  if (!request || request.status !== "pending") return;

  const now = new Date().toISOString();
  const { error } = await db.from("sales_payout_requests").update({ status: "paid", processed_at: now, admin_note: reference ? `Ref: ${reference}` : null }).eq("id", id).eq("status", "pending");
  if (error) return;
  await db.from("referral_sales").update({ status: "paid", paid_at: now }).eq("payout_request_id", id).eq("status", "approved");

  await logAdminAction(admin.id, "sales.payout_paid", {
    targetUserId: request.sales_id,
    entityType: "sales_payout_request",
    entityId: id,
    notes: reference || null,
    metadata: { amount: request.amount, platform_fee: request.platform_fee, net_amount: request.net_amount },
  });
  await notifyUser(request.sales_id, {
    category: "payment",
    title: "Your commission payout has been paid",
    sub: `${await fmtForProfile(request.sales_id, Number(request.net_amount))} was sent to your payout account.${reference ? ` Reference: ${reference}` : ""}`,
    link: "/sales/commissions",
    emailSubject: "BrandGills: your commission payout has been paid",
  });
  revalidatePath("/admin/withdrawals");
  revalidatePath("/admin/sales");
  revalidatePath("/admin/sales/tree");
  revalidatePath("/admin/sales/referrals");
  revalidatePath("/admin/sales/payouts");
}

export async function rejectSalesPayout(id: string, formData: FormData) {
  const admin = await requireRole("admin");
  const note = String(formData.get("admin_note") ?? "").trim();
  const db = createAdminClient();

  const { data: request } = await db.from("sales_payout_requests").select("id, sales_id, amount, status").eq("id", id).maybeSingle();
  if (!request || request.status !== "pending") return;

  await db.from("sales_payout_requests").update({ status: "rejected", processed_at: new Date().toISOString(), admin_note: note || null }).eq("id", id).eq("status", "pending");
  await db.from("referral_sales").update({ payout_request_id: null }).eq("payout_request_id", id);

  await logAdminAction(admin.id, "sales.payout_rejected", {
    targetUserId: request.sales_id,
    entityType: "sales_payout_request",
    entityId: id,
    notes: note || null,
    metadata: { amount: request.amount },
  });
  await notifyUser(request.sales_id, {
    category: "payment",
    title: "Your payout request was declined",
    sub: `${note || "Please check your payout details."} Your commissions are available to request again.`,
    link: "/sales/commissions",
    emailSubject: "BrandGills: payout request declined",
  });
  revalidatePath("/admin/withdrawals");
  revalidatePath("/admin/sales");
  revalidatePath("/admin/sales/tree");
  revalidatePath("/admin/sales/referrals");
  revalidatePath("/admin/sales/payouts");
}
