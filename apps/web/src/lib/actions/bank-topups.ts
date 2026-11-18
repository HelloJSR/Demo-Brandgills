"use server";

import { revalidatePath } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { getCurrentProfile, requireRole } from "@/lib/auth/require-role";
import { currencyForCountry, fmtCurrencyLocalized, localToInr } from "@/lib/currency";
import { logAdminAction } from "@/lib/admin/audit";
import { notifyUser } from "@/lib/admin/notify";
import { notifyAdmins } from "@/lib/notify";
import { setupPending } from "@/lib/setup-pending";

// Wallet top-ups by bank transfer (migration 0074). The brand pays into
// BrandGills' bank account and reports the transfer; an admin checks the bank
// statement and approves it (wallet credited once) or rejects it.

export type BankTopupState = { error?: string; success?: string } | undefined;

const MAX_PENDING = 5;
const missingTable = (m: string) => /bank_topups/.test(m) && /exist|schema cache|find the table/i.test(m);

export async function requestBankTopup(_prev: BankTopupState, fd: FormData): Promise<BankTopupState> {
  const profile = await getCurrentProfile();
  if (profile.account_type !== "brand" && profile.account_type !== "agency") return { error: "Only brand accounts can top up the wallet." };
  const amountLocal = Math.round(Number(String(fd.get("amount") ?? "").trim()) * 100) / 100;
  const reference = String(fd.get("reference") ?? "").trim().slice(0, 80);
  const note = String(fd.get("note") ?? "").trim().slice(0, 300);
  if (!(amountLocal > 0)) return { error: "Enter the amount you transferred." };
  if (reference.length < 4) return { error: "Enter the transfer reference from your bank (UTR / transaction id)." };

  const admin = createAdminClient();
  const { count, error: countError } = await admin.from("bank_topups").select("id", { count: "exact", head: true }).eq("profile_id", profile.id).eq("status", "pending");
  if (countError) return { error: missingTable(countError.message) ? setupPending("Bank transfer top-ups need migration 0074 — ask the admin to run it.") : countError.message };
  if ((count ?? 0) >= MAX_PENDING) return { error: `You already have ${MAX_PENDING} transfers waiting to be checked. We'll add them soon.` };

  const { error } = await admin.from("bank_topups").insert({
    profile_id: profile.id,
    amount_local: amountLocal,
    currency: currencyForCountry(profile.country).code,
    amount_inr: Math.round(localToInr(amountLocal, profile.country) * 100) / 100,
    reference,
    note: note || null,
  });
  if (error) return { error: error.message };
  await notifyAdmins({
    category: "payment",
    title: "New bank transfer to check",
    sub: `${profile.business_name || profile.full_name || profile.username || "A user"} says they sent ${currencyForCountry(profile.country).code} ${amountLocal.toLocaleString("en-US")} (ref ${reference}).`,
    link: "/admin/bank-transfers",
    emailSubject: `Bank transfer to check: ${profile.business_name || profile.full_name || profile.username || "A user"}`,
    emailBody: `${profile.business_name || profile.full_name || profile.username || "A user"} says they paid into the BrandGills account. Find it on the bank statement, then approve it to credit their wallet.`,
    details: [
      { label: "Amount", value: `${currencyForCountry(profile.country).code} ${amountLocal.toLocaleString("en-US", { minimumFractionDigits: 2 })}` },
      { label: "Reference", value: reference },
      ...(note ? [{ label: "Note", value: note }] : []),
    ],
    ctaLabel: "Check the transfer",
  });
  revalidatePath(`/${profile.account_type}/wallet`);
  revalidatePath("/admin/bank-transfers");
  return { success: "Thanks — we'll add it to your wallet as soon as the transfer reaches our account (usually within one working day)." };
}

/** Admin: the money is in the bank — credit the wallet (once). */
export async function approveBankTopup(id: string, _prev: BankTopupState, fd: FormData): Promise<BankTopupState> {
  const adminUser = await requireRole("admin");
  const note = String(fd.get("note") ?? "").trim().slice(0, 300);
  const db = createAdminClient();

  // pending → approved in one conditional update: two admins can't credit it twice.
  const { data: won } = await db
    .from("bank_topups")
    .update({ status: "approved", processed_by: adminUser.id, processed_at: new Date().toISOString(), admin_note: note || null })
    .eq("id", id)
    .eq("status", "pending")
    .select("id, profile_id, amount_inr, amount_local, currency, reference")
    .maybeSingle();
  if (!won) return { error: "This transfer was already handled." };

  const { data: tx, error } = await db
    .from("wallet_transactions")
    .insert({
      profile_id: won.profile_id,
      type: "escrow_deposit",
      description: `Wallet top-up by bank transfer (ref ${won.reference})`,
      amount: Number(won.amount_inr),
      direction: "credit",
    })
    .select("id")
    .single();
  if (error || !tx) {
    await db.from("bank_topups").update({ status: "pending", processed_by: null, processed_at: null }).eq("id", id);
    return { error: error?.message ?? "Couldn't credit the wallet." };
  }
  await db.from("bank_topups").update({ wallet_transaction_id: tx.id }).eq("id", id);

  const { data: owner } = await db.from("profiles").select("country, account_type").eq("id", won.profile_id).maybeSingle();
  await logAdminAction(adminUser.id, "bank_topup.approve", { targetUserId: won.profile_id, entityType: "bank_topup", entityId: id, notes: note || undefined, metadata: { amount_inr: won.amount_inr, reference: won.reference } });
  await notifyUser(won.profile_id, {
    category: "payment",
    title: "Bank transfer received",
    sub: `${fmtCurrencyLocalized(Number(won.amount_inr), owner?.country ?? null)} was added to your wallet.`,
    link: `/${owner?.account_type === "agency" ? "agency" : "brand"}/wallet`,
  });
  revalidatePath("/admin/bank-transfers");
  return { success: "Approved — the wallet is credited." };
}

/** Admin: the transfer can't be matched — say why. Nothing is credited. */
export async function rejectBankTopup(id: string, _prev: BankTopupState, fd: FormData): Promise<BankTopupState> {
  const adminUser = await requireRole("admin");
  const reason = String(fd.get("reason") ?? "").trim().slice(0, 300);
  if (!reason) return { error: "Say why — the brand sees this." };
  const db = createAdminClient();
  const { data: won } = await db
    .from("bank_topups")
    .update({ status: "rejected", processed_by: adminUser.id, processed_at: new Date().toISOString(), admin_note: reason })
    .eq("id", id)
    .eq("status", "pending")
    .select("id, profile_id, reference")
    .maybeSingle();
  if (!won) return { error: "This transfer was already handled." };
  const { data: owner } = await db.from("profiles").select("account_type").eq("id", won.profile_id).maybeSingle();
  await logAdminAction(adminUser.id, "bank_topup.reject", { targetUserId: won.profile_id, entityType: "bank_topup", entityId: id, notes: reason });
  await notifyUser(won.profile_id, {
    category: "payment",
    title: "We couldn't match your bank transfer",
    sub: `Ref ${won.reference}: ${reason}`,
    link: `/${owner?.account_type === "agency" ? "agency" : "brand"}/wallet`,
  });
  revalidatePath("/admin/bank-transfers");
  return { success: "Rejected — the brand has been told why." };
}
