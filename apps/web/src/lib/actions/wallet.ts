"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { CREDIT_PACKAGES } from "@brandgills/shared";

export type ActionState = { error?: string; success?: string } | undefined;

// -----------------------------------------------------------------------
// No payment gateway is connected yet (no Razorpay/Stripe keys in this
// project), so this credits the account directly instead of pretending to
// charge a card. When a real gateway is wired up, insert the
// credit_transactions row from its payment-confirmed webhook instead of
// here — the package list, UI and DB trigger that applies the balance all
// stay the same.
// -----------------------------------------------------------------------
export async function buyCredits(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const profile = await getCurrentProfile();
  const supabase = await createClient();

  const packageId = String(formData.get("package_id") ?? "");
  const pkg = CREDIT_PACKAGES.find((p) => p.id === packageId);
  if (!pkg) return { error: "Select a credit package." };

  const { error } = await supabase.from("credit_transactions").insert({
    profile_id: profile.id,
    type: "credit_purchase",
    description: `Purchased ${pkg.credits} credits`,
    amount: pkg.credits,
    direction: "credit",
  });
  if (error) return { error: error.message };

  revalidatePath("/creator/wallet");
  revalidatePath("/brand/wallet");
  return { success: `${pkg.credits} credits added to your account.` };
}

// -----------------------------------------------------------------------
// Brands fund their escrow wallet before they can post a paid campaign
// (createCampaign checks wallet_balance >= budget and debits it). No
// payment gateway is connected yet, so — same as buyCredits above — this
// credits the balance directly instead of charging a card.
// -----------------------------------------------------------------------
export async function fundEscrow(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const profile = await getCurrentProfile();
  if (profile.account_type !== "brand" && profile.account_type !== "agency") {
    return { error: "Only brand accounts can fund escrow." };
  }

  const amountRaw = String(formData.get("amount") ?? "").trim();
  const amount = Number(amountRaw);
  if (!amountRaw || !(amount > 0)) return { error: "Enter a valid amount." };

  const { error } = await createAdminClient().from("wallet_transactions").insert({
    profile_id: profile.id,
    type: "escrow_deposit",
    description: "Escrow wallet top-up",
    amount,
    direction: "credit",
  });
  if (error) return { error: error.message };

  revalidatePath("/brand/wallet");
  revalidatePath("/brand/campaigns");
  revalidatePath("/brand/dashboard");
  return { success: `${amount.toLocaleString()} added to your escrow wallet.` };
}

export async function savePayoutDetails(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const profile = await getCurrentProfile();
  const supabase = await createClient();

  const method = String(formData.get("payout_method") ?? "");
  if (method !== "upi" && method !== "bank") return { error: "Choose a payout method." };

  const update: Record<string, string | null> = { payout_method: method };
  if (method === "upi") {
    const upiId = String(formData.get("payout_upi_id") ?? "").trim();
    if (!upiId) return { error: "Enter your UPI ID." };
    update.payout_upi_id = upiId;
  } else {
    const holder = String(formData.get("payout_bank_holder_name") ?? "").trim();
    const account = String(formData.get("payout_bank_account") ?? "").trim();
    const ifsc = String(formData.get("payout_bank_ifsc") ?? "").trim();
    if (!holder || !account || !ifsc) return { error: "Fill in account holder name, account number and IFSC." };
    update.payout_bank_holder_name = holder;
    update.payout_bank_account = account;
    update.payout_bank_ifsc = ifsc;
  }

  const { error } = await supabase.from("profiles").update(update).eq("id", profile.id);
  if (error) return { error: error.message };

  revalidatePath("/creator/wallet");
  return { success: "Payout details saved." };
}

// -----------------------------------------------------------------------
// No payout API is connected yet, so this doesn't move real money — it
// reserves the amount from the wallet immediately (so it can't be
// double-withdrawn) and creates a tracked request. An admin sends the
// money manually via their own banking/UPI app, then marks it paid from
// /admin/withdrawals. wallet_transactions is admin-insert-only under RLS,
// so the debit is routed through the service-role client, same as the
// escrow-funding and payout-release flows.
// -----------------------------------------------------------------------
export async function requestWithdrawal(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const profile = await getCurrentProfile();
  const supabase = await createClient();

  if (!profile.payout_method) return { error: "Add your payout details first." };

  const amountRaw = String(formData.get("amount") ?? "").trim();
  const amount = Number(amountRaw);
  if (!amountRaw || !(amount > 0)) return { error: "Enter a valid amount." };
  if (amount > (profile.wallet_balance ?? 0)) return { error: "You can't withdraw more than your wallet balance." };

  const payoutDetails =
    profile.payout_method === "upi"
      ? { upi_id: profile.payout_upi_id ?? "" }
      : {
          holder_name: profile.payout_bank_holder_name ?? "",
          account: profile.payout_bank_account ?? "",
          ifsc: profile.payout_bank_ifsc ?? "",
        };

  const { data: request, error: reqError } = await supabase
    .from("withdrawal_requests")
    .insert({
      creator_id: profile.id,
      amount,
      payout_method: profile.payout_method,
      payout_details: payoutDetails,
    })
    .select("id")
    .single();
  if (reqError) return { error: reqError.message };

  const { error: txError } = await createAdminClient().from("wallet_transactions").insert({
    profile_id: profile.id,
    type: "withdrawal",
    description: "Withdrawal requested",
    amount,
    direction: "debit",
  });
  if (txError) {
    // The balance debit failed — don't leave a tracked request with nothing
    // actually reserved behind it.
    await supabase.from("withdrawal_requests").delete().eq("id", request.id);
    return { error: txError.message };
  }

  revalidatePath("/creator/wallet");
  return { success: `Withdrawal of ${amount} requested — we'll process it and update the status here.` };
}
