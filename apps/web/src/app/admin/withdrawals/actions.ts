"use server";

import { revalidatePath } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireRole } from "@/lib/auth/require-role";
import { logAdminAction } from "@/lib/admin/audit";
import { notifyUser } from "@/lib/admin/notify";
import { fmtForProfile } from "@/lib/profile-currency";
import { getPlatformSettings, withdrawalFeeFor } from "@/lib/platform-settings";
import { adminCanAccess, businessTypeOf } from "@brandgills/shared";

// -----------------------------------------------------------------------
// Creator withdrawals (Admin → Withdrawals). Every step runs inside the
// admin_settle_withdrawal() database function (migration 0115). The status
// is checked in the same UPDATE, so a request can only be paid, rejected or
// failed once: a double-click or two admins at once can't pay AND refund it.
// Only super admins and finance admins may act (checked here and in the DB).
// -----------------------------------------------------------------------
type SettleAction = "paid" | "rejected" | "failed";
type SettledRequest = { id: string; creator_id: string; amount: number; platform_fee: number | null; net_amount: number | null; payout_reference: string | null };

async function settleWithdrawal(id: string, action: SettleAction, note: string, reference: string): Promise<{ adminId: string; request: SettledRequest } | null> {
  const admin = await requireRole("admin");
  if (!adminCanAccess(admin.admin_role ?? null, "/admin/withdrawals")) return null;
  const db = createAdminClient();
  // Requests from before migration 0057 carry no fee; the database uses this one for them.
  const { data: current } = await db.from("withdrawal_requests").select("amount").eq("id", id).maybeSingle();
  if (!current) return null;
  const feeIfMissing = withdrawalFeeFor(await getPlatformSettings(), Number(current.amount));
  const { data, error } = await db.rpc("admin_settle_withdrawal", {
    p_id: id,
    p_action: action,
    p_admin: admin.id,
    p_note: note || null,
    p_reference: reference || null,
    p_fee_if_missing: feeIfMissing,
  });
  if (error || !data) {
    console.error(`[withdrawals] ${action} ${id} failed: ${error?.message ?? "no row returned"}`);
    return null;
  }
  return { adminId: admin.id, request: data as SettledRequest };
}

function revalidateWithdrawals() {
  revalidatePath("/admin/withdrawals");
  revalidatePath("/admin/transactions");
  revalidatePath("/creator/wallet");
  revalidatePath("/brand/wallet");
  revalidatePath("/agency/wallet");
}

/** The requester's wallet page: creators, brands, and agencies (Brand Portal at /agency/…). */
async function walletPathOf(profileId: string): Promise<string> {
  const { data } = await createAdminClient().from("profiles").select("account_type, metadata").eq("id", profileId).maybeSingle<{ account_type: string; metadata: Record<string, unknown> | null }>();
  if (!data || data.account_type === "creator") return "/creator/wallet";
  return data.account_type === "agency" || businessTypeOf(data.metadata) === "agency" ? "/agency/wallet" : "/brand/wallet";
}

export async function markWithdrawalPaid(id: string, formData: FormData) {
  const reference = String(formData.get("reference") ?? "").trim();
  const done = await settleWithdrawal(id, "paid", "", reference);
  if (!done) return revalidateWithdrawals();
  const { adminId, request } = done;
  const fee = Number(request.platform_fee ?? 0);
  const net = Number(request.net_amount ?? request.amount);

  await logAdminAction(adminId, "payout.paid", {
    targetUserId: request.creator_id,
    entityType: "withdrawal_request",
    entityId: id,
    notes: reference || null,
    metadata: { amount: request.amount, platform_fee: fee, net_amount: net },
  });
  const feeNote = fee > 0 ? ` (${await fmtForProfile(request.creator_id, fee)} platform fee deducted from ${await fmtForProfile(request.creator_id, Number(request.amount))})` : "";
  await notifyUser(request.creator_id, {
    category: "payment",
    title: "Your withdrawal has been paid",
    sub: `${await fmtForProfile(request.creator_id, net)} was sent to your payout account${feeNote}.${reference ? ` Reference: ${reference}` : ""}`,
    link: await walletPathOf(request.creator_id),
    emailSubject: "BrandGills: your withdrawal has been paid",
  });
  revalidateWithdrawals();
}

// Rejecting returns the held amount to the creator's wallet.
export async function rejectWithdrawal(id: string, formData: FormData) {
  const note = String(formData.get("admin_note") ?? "").trim();
  const done = await settleWithdrawal(id, "rejected", note, "");
  if (!done) return revalidateWithdrawals();
  const { adminId, request } = done;

  await logAdminAction(adminId, "payout.rejected", {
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
    link: await walletPathOf(request.creator_id),
    emailSubject: "BrandGills: withdrawal request declined",
  });
  revalidateWithdrawals();
}

// A payout already marked paid that the bank sent back (wrong or closed
// account…): the full amount returns to the creator's wallet.
export async function markWithdrawalFailed(id: string, formData: FormData) {
  const note = String(formData.get("admin_note") ?? "").trim();
  const done = await settleWithdrawal(id, "failed", note, "");
  if (!done) return revalidateWithdrawals();
  const { adminId, request } = done;

  await logAdminAction(adminId, "payout.failed", {
    targetUserId: request.creator_id,
    entityType: "withdrawal_request",
    entityId: id,
    notes: note || null,
    metadata: { amount: request.amount, reference: request.payout_reference },
  });
  await notifyUser(request.creator_id, {
    category: "payment",
    title: "Your withdrawal payout failed",
    sub: `${note || "The bank returned the transfer."} The full amount is back in your wallet. Check your bank details and request again.`,
    link: await walletPathOf(request.creator_id),
    emailSubject: "BrandGills: withdrawal payout failed",
  });
  revalidateWithdrawals();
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
