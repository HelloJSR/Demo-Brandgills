"use server";

import { isValidIban, isValidSwift, normalizeIban } from "@/lib/iban";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { getCreditPackages, getPlatformSettings } from "@/lib/platform-settings";
import { fmtCurrencyLocalized, inrToLocal, localToInr } from "@/lib/currency";
import { recordSaleWithOverrides } from "@/lib/sales-commission";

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
  // Packages are admin-managed (Admin → Credits & Commission); only active
  // ones can be bought.
  const pkg = (await getCreditPackages()).find((p) => p.id === packageId);
  if (!pkg) return { error: "Select a credit package." };

  const { error } = await supabase.from("credit_transactions").insert({
    profile_id: profile.id,
    type: "credit_purchase",
    description: `Purchased ${pkg.credits} credits`,
    amount: pkg.credits,
    direction: "credit",
    price_inr: pkg.priceInr,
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

  // Entered in the brand's own currency; stored in INR.
  const amountRaw = String(formData.get("amount") ?? "").trim();
  const localAmount = Number(amountRaw);
  if (!amountRaw || !(localAmount > 0)) return { error: "Enter a valid amount." };
  const amount = localToInr(localAmount, profile.country);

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
  return { success: `${fmtCurrencyLocalized(amount, profile.country)} added to your escrow wallet.` };
}

export async function savePayoutDetails(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const profile = await getCurrentProfile();
  const supabase = await createClient();

  const method = String(formData.get("payout_method") ?? "");
  if (method !== "upi" && method !== "bank" && method !== "iban") return { error: "Choose a payout method." };

  const update: Record<string, string | null> = { payout_method: method };
  if (method === "upi") {
    const upiId = String(formData.get("payout_upi_id") ?? "").trim();
    if (!upiId) return { error: "Enter your UPI ID." };
    update.payout_upi_id = upiId;
  } else if (method === "iban") {
    const holder = String(formData.get("payout_bank_holder_name") ?? "").trim();
    const iban = normalizeIban(String(formData.get("payout_iban") ?? ""));
    const swift = String(formData.get("payout_swift") ?? "").replace(/\s+/g, "").toUpperCase();
    const bankName = String(formData.get("payout_bank_name") ?? "").trim();
    if (!holder || !iban || !swift || !bankName) return { error: "Fill in account holder name, IBAN, SWIFT/BIC and bank name." };
    if (!isValidIban(iban)) return { error: "That IBAN doesn't look right — check it against your bank statement." };
    if (!isValidSwift(swift)) return { error: "SWIFT/BIC should be 8 or 11 letters/numbers (e.g. NBADAEAA)." };
    update.payout_bank_holder_name = holder;
    update.payout_iban = iban;
    update.payout_swift = swift;
    update.payout_bank_name = bankName;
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
  if (error) return { error: /payout_iban|payout_swift|payout_bank_name|payout_method_check/.test(error.message) ? "International payouts aren't set up yet (run migration 0041)." : error.message };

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

  // Entered in the creator's own currency; stored in INR.
  const amountRaw = String(formData.get("amount") ?? "").trim();
  const localAmount = Number(amountRaw);
  if (!amountRaw || !(localAmount > 0)) return { error: "Enter a valid amount." };
  const balance = profile.wallet_balance ?? 0;
  if (localAmount > inrToLocal(balance, profile.country)) return { error: "You can't withdraw more than your wallet balance." };
  // Withdrawing the full (rounded) balance shouldn't fail on conversion rounding.
  const amount = Math.min(localToInr(localAmount, profile.country), balance);
  const minWithdrawal = (await getPlatformSettings()).payouts.min_withdrawal_inr;
  if (amount < minWithdrawal) return { error: `The minimum withdrawal is ${fmtCurrencyLocalized(minWithdrawal, profile.country)}.` };

  const payoutDetails =
    profile.payout_method === "upi"
      ? { upi_id: profile.payout_upi_id ?? "" }
      : profile.payout_method === "iban"
        ? {
            holder_name: profile.payout_bank_holder_name ?? "",
            iban: profile.payout_iban ?? "",
            swift: profile.payout_swift ?? "",
            bank_name: profile.payout_bank_name ?? "",
          }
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
  return { success: `Withdrawal of ${fmtCurrencyLocalized(amount, profile.country)} requested — we'll process it and update the status here.` };
}

// -----------------------------------------------------------------------
// Membership plans are admin-defined (Admin → Membership Plans). Same as
// buyCredits: no payment gateway is connected yet, so subscribing activates
// the plan directly — swap in a payment-confirmed webhook once Razorpay /
// Cashfree keys exist. Renewing an active plan extends it from its current
// expiry. Membership fields are privileged (users can't write them), so the
// activation goes through the service-role client after the checks below.
// -----------------------------------------------------------------------
export async function subscribeMembership(planId: string, _prev: ActionState, _formData: FormData): Promise<ActionState> {
  const profile = await getCurrentProfile();
  const admin = createAdminClient();

  const { data: plan } = await admin
    .from("membership_plans")
    .select("id, name, audience, price_inr, duration_days, credits_included, active")
    .eq("id", planId)
    .maybeSingle();
  if (!plan || !plan.active) return { error: "This plan isn't available." };
  const audienceOk = plan.audience === "all" || (plan.audience === "creator" ? profile.account_type === "creator" : profile.account_type === "brand" || profile.account_type === "agency");
  if (!audienceOk) return { error: "This plan isn't available for your account type." };

  const now = Date.now();
  const currentExpiry = profile.membership_expires_at ? new Date(profile.membership_expires_at).getTime() : 0;
  const renewing = profile.membership_plan === plan.name && currentExpiry > now;
  const startsAt = new Date(renewing ? currentExpiry : now);
  const expiresAt = new Date(startsAt.getTime() + plan.duration_days * 86_400_000);

  const { error } = await admin
    .from("profiles")
    .update({ membership_plan: plan.name, membership_expires_at: expiresAt.toISOString() })
    .eq("id", profile.id);
  if (error) return { error: error.message };

  await admin.from("membership_subscriptions").insert({
    profile_id: profile.id,
    plan_id: plan.id,
    plan_name: plan.name,
    price_inr: plan.price_inr,
    starts_at: startsAt.toISOString(),
    expires_at: expiresAt.toISOString(),
    source: "self",
  });

  if (plan.credits_included > 0) {
    await admin.from("credit_transactions").insert({
      profile_id: profile.id,
      type: "membership_credits",
      description: `${plan.name} membership — included credits`,
      amount: plan.credits_included,
      direction: "credit",
    });
  }

  // Sales referral attribution (proposal §4.22): a membership bought by a
  // user who signed up through a sales member's link is credited to them.
  // The referrer's sponsors up the chain earn their team overrides too.
  if (profile.referred_by && Number(plan.price_inr) > 0) {
    const { data: referrer } = await admin.from("profiles").select("account_type").eq("id", profile.referred_by).maybeSingle();
    if (referrer?.account_type === "sales") {
      await recordSaleWithOverrides({
        salesId: profile.referred_by,
        customerId: profile.id,
        source: "platform",
        itemType: profile.account_type === "creator" ? "creator_membership" : "brand_membership",
        itemLabel: `${plan.name} membership${renewing ? " (renewal)" : ""}`,
        saleAmount: Number(plan.price_inr),
      });
    }
  }

  revalidatePath(`/${profile.account_type}/wallet`);
  return { success: renewing ? `${plan.name} renewed until ${expiresAt.toLocaleDateString("en-IN")}.` : `${plan.name} is now active.` };
}
