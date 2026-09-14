"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireRole } from "@/lib/auth/require-role";

export async function markWithdrawalPaid(id: string) {
  await requireRole("admin");
  const supabase = await createClient();
  await supabase.from("withdrawal_requests").update({ status: "paid", processed_at: new Date().toISOString() }).eq("id", id);
  revalidatePath("/admin/withdrawals");
}

// Rejecting refunds the reserved amount back to the creator's wallet — the
// original request debited it immediately on submission.
export async function rejectWithdrawal(id: string, formData: FormData) {
  await requireRole("admin");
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

  revalidatePath("/admin/withdrawals");
}
