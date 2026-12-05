"use server";

import { isValidIban, isValidSwift, normalizeIban } from "@/lib/iban";
import { revalidatePath } from "next/cache";
import { notifyAdmins } from "@/lib/notify";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { getCreditPackages, getPlatformSettings, withdrawalFeeFor } from "@/lib/platform-settings";
import { planFits } from "@/lib/plan-audience";
import { fmtCurrencyLocalized, inrToLocal, localToInr } from "@/lib/currency";
import { stripeConfigured } from "@/lib/stripe";
import { activateMembership, planTrialEligibility, upgradeCreditFor } from "@/lib/membership";
import { checkCoupon } from "@/lib/coupons";
import { countryPrice, membershipPrice } from "@/lib/country-pricing";
import { parsePlanRef } from "@/lib/plan-billing";
import { gateActionFeature } from "@/lib/features";
import { setupPending } from "@/lib/setup-pending";

export type ActionState = { error?: string; success?: string } | undefined;

// -----------------------------------------------------------------------
// No payment gateway is connected yet (no Stripe keys in this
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
  if (!planFits({ audience: pkg.audience ?? "all" }, profile)) return { error: "This credit package isn't available for your account type." };
  // With Stripe connected a paid pack is only added after the payment is verified (lib/actions/payments.ts).
  const price = await countryPrice("credits", pkg.id, Number(pkg.priceInr), profile.country);
  if (price.hidden) return { error: "This credit package isn't available in your country." };
  if (stripeConfigured() && price.priceInr > 0) return { error: "Please pay online to buy this pack." };

  const { error } = await supabase.from("credit_transactions").insert({
    profile_id: profile.id,
    type: "credit_purchase",
    description: `Purchased ${pkg.credits} credits`,
    amount: pkg.credits,
    direction: "credit",
    price_inr: price.priceInr,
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
    return { error: "Only brand accounts can top up the wallet." };
  }

  // Entered in the brand's own currency; stored in INR.
  const amountRaw = String(formData.get("amount") ?? "").trim();
  const localAmount = Number(amountRaw);
  if (!amountRaw || !(localAmount > 0)) return { error: "Enter a valid amount." };
  const amount = localToInr(localAmount, profile.country);
  // With Stripe connected, money only enters the wallet after a verified payment.
  if (stripeConfigured()) return { error: "Please pay online to top up your wallet." };

  const { error } = await createAdminClient().from("wallet_transactions").insert({
    profile_id: profile.id,
    type: "escrow_deposit",
    description: "Wallet top-up",
    amount,
    direction: "credit",
  });
  if (error) return { error: error.message };

  revalidatePath("/brand/wallet");
  revalidatePath("/brand/campaigns");
  revalidatePath("/brand/dashboard");
  return { success: `${fmtCurrencyLocalized(amount, profile.country)} added to your wallet.` };
}

export async function savePayoutDetails(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const profile = await getCurrentProfile();
  const supabase = await createClient();

  const method = String(formData.get("payout_method") ?? "");
  if (method !== "bank" && method !== "iban") return { error: "Add your bank details." };

  const update: Record<string, string | null> = { payout_method: method };
  if (method === "iban") {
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
  if (error) return { error: /payout_iban|payout_swift|payout_bank_name|payout_method_check/.test(error.message) ? setupPending("International payouts aren't set up yet (run migration 0041).") : error.message };

  revalidatePath("/creator/wallet");
  return { success: "Payout details saved." };
}

// -----------------------------------------------------------------------
// No payout API is connected yet, so this doesn't move real money — it
// reserves the amount from the wallet immediately (so it can't be
// double-withdrawn) and creates a tracked request. An admin sends the
// money manually from their own bank, then marks it paid from
// /admin/withdrawals. wallet_transactions is admin-insert-only under RLS,
// so the debit is routed through the service-role client, same as the
// escrow-funding and payout-release flows.
// -----------------------------------------------------------------------
export async function requestWithdrawal(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const profile = await getCurrentProfile();
  const supabase = await createClient();

  if (profile.payout_method !== "bank" && profile.payout_method !== "iban") return { error: "Add your bank details first." };

  // Entered in the creator's own currency; stored in INR.
  const amountRaw = String(formData.get("amount") ?? "").trim();
  const localAmount = Number(amountRaw);
  if (!amountRaw || !(localAmount > 0)) return { error: "Enter a valid amount." };
  const balance = profile.wallet_balance ?? 0;
  if (localAmount > inrToLocal(balance, profile.country)) return { error: "You can't withdraw more than your wallet balance." };
  // Withdrawing the full (rounded) balance shouldn't fail on conversion rounding.
  const amount = Math.min(localToInr(localAmount, profile.country), balance);
  const settings = await getPlatformSettings();
  const minWithdrawal = settings.payouts.min_withdrawal_inr;
  if (amount < minWithdrawal) return { error: `The minimum withdrawal is ${fmtCurrencyLocalized(minWithdrawal, profile.country)}.` };
  // The platform fee is fixed now, so the creator knows exactly what they will
  // receive; the admin confirms it when approving the request.
  const fee = withdrawalFeeFor(settings, amount);
  if (fee >= amount) return { error: "The platform fee is higher than this withdrawal — enter a larger amount." };
  const net = Math.round((amount - fee) * 100) / 100;

  const gate = await gateActionFeature(profile.id, "creator.withdraw");
  if (!gate.ok) return { error: gate.error };

  const payoutDetails =
    profile.payout_method === "iban"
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

  const base = { creator_id: profile.id, amount, payout_method: profile.payout_method, payout_details: payoutDetails };
  // The fee columns come from migration 0057; until it has run, fall back to
  // a plain request (the fee is then worked out again when it is approved).
  let { data: request, error: reqError } = await supabase
    .from("withdrawal_requests")
    .insert({ ...base, platform_fee: fee, net_amount: net })
    .select("id")
    .single();
  if (reqError && /platform_fee|net_amount|wallet_transaction_id/.test(reqError.message)) {
    ({ data: request, error: reqError } = await supabase.from("withdrawal_requests").insert(base).select("id").single());
  }
  if (reqError || !request) return { error: reqError?.message ?? "Couldn't create the withdrawal request." };

  const { data: tx, error: txError } = await createAdminClient()
    .from("wallet_transactions")
    .insert({
      profile_id: profile.id,
      type: "withdrawal",
      description: fee > 0 ? "Withdrawal requested (platform fee applies on approval)" : "Withdrawal requested",
      amount,
      direction: "debit",
    })
    .select("id")
    .single();
  if (!txError && tx) await supabase.from("withdrawal_requests").update({ wallet_transaction_id: tx.id }).eq("id", request.id);
  if (txError) {
    // The balance debit failed — don't leave a tracked request with nothing
    // actually reserved behind it.
    await supabase.from("withdrawal_requests").delete().eq("id", request.id);
    return { error: txError.message };
  }

  await notifyAdmins({
    category: "payment",
    title: "New withdrawal request",
    sub: `${profile.business_name || profile.full_name || profile.username || "A user"} asked to withdraw ${fmtCurrencyLocalized(amount, "AE")}.`,
    link: "/admin/withdrawals",
    emailSubject: `Withdrawal request: ${profile.business_name || profile.full_name || profile.username || "A user"}`,
    emailBody: `${profile.business_name || profile.full_name || profile.username || "A user"} asked to withdraw money from their wallet. Send it to their bank, then mark the request paid.`,
    details: [
      { label: "Requested", value: fmtCurrencyLocalized(amount, "AE") },
      { label: "Platform fee", value: fmtCurrencyLocalized(fee, "AE") },
      { label: "To send", value: fmtCurrencyLocalized(net, "AE") },
    ],
    ctaLabel: "Open payout requests",
  });
  revalidatePath("/creator/wallet");
  return {
    success:
      fee > 0
        ? `Withdrawal of ${fmtCurrencyLocalized(amount, profile.country)} requested. Platform fee ${fmtCurrencyLocalized(fee, profile.country)} — you will receive ${fmtCurrencyLocalized(net, profile.country)} once it is approved.`
        : `Withdrawal of ${fmtCurrencyLocalized(amount, profile.country)} requested — we'll process it and update the status here.`,
  };
}

// -----------------------------------------------------------------------
// Free plans activate straight away. With Stripe connected, a paid plan is
// only activated after its payment is verified (lib/actions/payments.ts).
// -----------------------------------------------------------------------
/** `planId` is the plan id, or "<id>:monthly|quarterly|yearly" for one billing period (lib/plan-billing.ts). */
export async function subscribeMembership(planId: string, couponCode: string | undefined, _prev: ActionState, _formData: FormData): Promise<ActionState> {
  const profile = await getCurrentProfile();
  const ref = parsePlanRef(planId);
  // "*": price_yearly_inr only exists once migration 0096 has been run.
  const { data: plan } = await createAdminClient().from("membership_plans").select("*").eq("id", ref.planId).maybeSingle();
  const price = plan ? await membershipPrice(plan, profile.country, ref.period) : null;
  if (plan && !price?.option) return { error: "This plan isn't sold for that billing period any more. Pick another option." };
  if (price?.hidden && profile.membership_plan !== plan?.name) return { error: "This plan isn't available in your country." };
  if (stripeConfigured() && price && price.priceInr > 0) return { error: "Please pay online to choose this plan." };
  // No payment gateway (demo activation): a coupon still works, the plan is just activated at the lower price.
  if (couponCode && plan && price) {
    const check = await checkCoupon(profile, couponCode, { ...plan, price_inr: price.priceInr });
    if (!check.ok) return { error: check.error };
    const upgrade = await upgradeCreditFor(profile, plan.name, price.priceInr);
    return activateMembership(profile, planId, Math.max(0, check.finalInr - (upgrade?.creditInr ?? 0)), undefined, { id: check.coupon.id, code: check.coupon.code, originalInr: check.originalInr, discountInr: check.discountInr });
  }
  return activateMembership(profile, planId);
}

// -----------------------------------------------------------------------
// Free trial of a membership plan (Admin → Membership Plans → "Free trial").
// Once per account, and only while no paid plan is running. The plan is
// active for its trial days with no charge and no included credits; after
// that the member buys it to keep it (a purchase during the trial starts
// when the trial ends). Needs migration 0095.
// -----------------------------------------------------------------------
export async function startPlanTrial(planId: string, _prev: ActionState, _formData: FormData): Promise<ActionState> {
  const profile = await getCurrentProfile();
  const admin = createAdminClient();
  const { data: plan, error } = await admin.from("membership_plans").select("id, name, audience, price_inr, active, trial_days").eq("id", planId).maybeSingle();
  if (error) return { error: /trial_days/.test(error.message) ? "Free trials aren't switched on yet." : error.message };
  if (!plan || !plan.active) return { error: "This plan isn't available." };
  const days = Number(plan.trial_days) || 0;
  if (days <= 0) return { error: "This plan has no free trial." };
  if (!planFits(plan, profile)) return { error: "This plan isn't available for your account type." };
  const price = await countryPrice("membership", plan.id, Number(plan.price_inr), profile.country);
  if (price.hidden) return { error: "This plan isn't available in your country." };

  const eligible = await planTrialEligibility(profile);
  if (!eligible.ok) return { error: eligible.why };

  const now = Date.now();
  const expiresAt = new Date(now + days * 86_400_000);
  const { error: profileError } = await admin.from("profiles").update({ membership_plan: plan.name, membership_expires_at: expiresAt.toISOString() }).eq("id", profile.id);
  if (profileError) return { error: profileError.message };
  const { error: subError } = await admin.from("membership_subscriptions").insert({
    profile_id: profile.id,
    plan_id: plan.id,
    plan_name: plan.name,
    price_inr: 0,
    starts_at: new Date(now).toISOString(),
    expires_at: expiresAt.toISOString(),
    source: "self",
    is_trial: true,
  });
  if (subError) {
    // Without the record the trial could be started again, so take it back.
    await admin.from("profiles").update({ membership_plan: profile.membership_plan, membership_expires_at: profile.membership_expires_at }).eq("id", profile.id);
    return { error: /is_trial/.test(subError.message) ? "Free trials aren't switched on yet." : subError.message };
  }

  revalidatePath(`/${profile.account_type}/membership`);
  revalidatePath(`/${profile.account_type}/wallet`);
  revalidatePath("/brand", "layout");
  revalidatePath("/creator", "layout");
  return { success: `Your ${days}-day free trial of ${plan.name} has started. It ends on ${expiresAt.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}.` };
}
