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
import { activateMembership, upgradeCreditFor } from "@/lib/membership";
import { checkCoupon } from "@/lib/coupons";
import { countryPrice, membershipPrice } from "@/lib/country-pricing";
import { parsePlanRef } from "@/lib/plan-billing";
import { gateActionFeature } from "@/lib/features";
import { setupPending } from "@/lib/setup-pending";
import { creatorGateApplies } from "@/lib/creator-gate";
import { notifyUser } from "@/lib/admin/notify";
import { getActor } from "@/lib/workspace";
import { businessTypeOf, type Profile } from "@brandgills/shared";
import { headers } from "next/headers";
import { setTrialAutoBilling, startTrial } from "@/lib/plan-trial-billing";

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

  // Users may only insert debits (migration 0108), so the server adds the credits.
  const { error } = await createAdminClient().from("credit_transactions").insert({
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
  // Bank details decide where money is sent: only the account itself sets them,
  // never a team member or agency working in a brand's workspace.
  if (await getActor()) return { error: "Only the account owner can change payout bank details." };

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

  // Changing an existing payout account: tell the owner (in-app + email), and new
  // withdrawals wait 24 hours (the database stamps the change, migration 0115).
  const changed = !!profile.payout_method && Object.entries(update).some(([k, v]) => (profile as unknown as Record<string, unknown>)[k] !== v);
  if (changed) {
    await notifyUser(profile.id, {
      category: "payment",
      title: "Your payout bank details were changed",
      sub: "If this wasn't you, contact support right away. For your safety, new withdrawals open 24 hours after a change.",
      link: walletPathFor(profile),
      emailSubject: "BrandGills: your payout bank details were changed",
    });
  }

  revalidateWallets();
  return { success: changed ? "Payout details saved. Withdrawals to the new account open in 24 hours." : "Payout details saved." };
}

// -----------------------------------------------------------------------
// No payout API is connected yet, so this doesn't move real money — it
// holds the amount in the wallet and creates a tracked request. An admin
// sends the money manually from the BrandGills bank, then marks it paid
// from /admin/withdrawals (or rejects it, which returns the hold).
// The hold and the request are written together by the request_withdrawal()
// database function (migration 0115), with the wallet row locked, so two
// requests at once can't spend the same balance.
// -----------------------------------------------------------------------
/** New payout bank details wait this long before a withdrawal can use them. */
const PAYOUT_CHANGE_HOLD_HOURS = 24;

/** Where an account's wallet lives (agencies open the Brand Portal's wallet at /agency/…). */
function walletPathFor(profile: { account_type: string; metadata?: unknown }): string {
  if (profile.account_type === "creator") return "/creator/wallet";
  return businessTypeOf(profile.metadata as Profile["metadata"]) === "agency" || profile.account_type === "agency" ? "/agency/wallet" : "/brand/wallet";
}

function revalidateWallets() {
  revalidatePath("/creator/wallet");
  revalidatePath("/brand/wallet");
  revalidatePath("/agency/wallet");
}

function withdrawalErrorMessage(raw: string, country: string | null | undefined, minInr: number): string {
  const code = /wd_[a-z_]+/.exec(raw)?.[0];
  switch (code) {
    case "wd_not_creator":
    case "wd_not_allowed_account":
      return "This account can't withdraw money.";
    case "wd_inactive":
      return "Your account isn't active, so withdrawals are paused. Contact support.";
    case "wd_no_bank":
      return "Add your bank details first.";
    case "wd_bank_hold":
      return `Your bank details were changed recently. For your safety, withdrawals open ${PAYOUT_CHANGE_HOLD_HOURS} hours after a change.`;
    case "wd_bad_amount":
      return "Enter a valid amount.";
    case "wd_below_min":
      return `The minimum withdrawal is ${fmtCurrencyLocalized(minInr, country)}.`;
    case "wd_fee":
      return "The platform fee is higher than this withdrawal — enter a larger amount.";
    case "wd_balance":
      return "You can't withdraw more than your wallet balance.";
    case "wd_pending":
      return "You already have a withdrawal waiting for approval. You can request another once it is processed.";
    default:
      if (/request_withdrawal|function .* does not exist|schema cache/i.test(raw)) return setupPending("Withdrawals need migration 0115_withdrawal_hardening.sql.");
      return raw || "Couldn't create the withdrawal request.";
  }
}

export async function requestWithdrawal(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const profile = await getCurrentProfile();
  const db = createAdminClient();

  // Creators withdraw their earnings. Brands and agencies take unused wallet money
  // back to their bank: money secured for campaigns and collaborations has
  // already left wallet_balance, so only the free balance can go (migration 0116).
  const isCreator = profile.account_type === "creator";
  if (!isCreator && profile.account_type !== "brand" && profile.account_type !== "agency") return { error: "This account can't withdraw money." };
  // Only the account itself — never a team member or agency working in a brand's workspace.
  if (await getActor()) return { error: "Only the account owner can withdraw money." };
  if (profile.payout_method !== "bank" && profile.payout_method !== "iban") return { error: "Add your bank details first." };

  // New creators (the verification gate) must be verified before money leaves.
  if (isCreator && creatorGateApplies(profile.created_at)) {
    const { data: cp } = await db.from("creator_profiles").select("verification_status").eq("profile_id", profile.id).maybeSingle<{ verification_status: string | null }>();
    if (cp?.verification_status !== "verified") return { error: "Complete your verification (KYC) before withdrawing." };
  }

  // Entered in the creator's own currency; stored in INR. The balance check here
  // is only for a friendly message — request_withdrawal() re-checks it with the
  // wallet locked.
  const amountRaw = String(formData.get("amount") ?? "").trim();
  const localAmount = Number(amountRaw);
  if (!amountRaw || !Number.isFinite(localAmount) || !(localAmount > 0)) return { error: "Enter a valid amount." };
  const balance = profile.wallet_balance ?? 0;
  if (localAmount > inrToLocal(balance, profile.country)) return { error: "You can't withdraw more than your wallet balance." };
  // Withdrawing the full (rounded) balance shouldn't fail on conversion rounding.
  const amount = Math.round(Math.min(localToInr(localAmount, profile.country), balance) * 100) / 100;
  const settings = await getPlatformSettings();
  // Whole rupees: the setting can carry paise (e.g. 1,000 AED = ₹22,727.27) but the
  // minimum is shown rounded, so typing exactly what is shown must be accepted.
  const minWithdrawal = Math.floor(Number(settings.payouts.min_withdrawal_inr) || 0);
  if (amount < minWithdrawal) return { error: `The minimum withdrawal is ${fmtCurrencyLocalized(minWithdrawal, profile.country)}.` };
  // The platform fee is fixed now, so the creator knows exactly what they will receive.
  // It is the creator fee: a brand gets its own unused money back in full.
  const fee = isCreator ? withdrawalFeeFor(settings, amount) : 0;
  if (fee >= amount) return { error: "The platform fee is higher than this withdrawal — enter a larger amount." };
  const net = Math.round((amount - fee) * 100) / 100;

  // Creator plans can switch withdrawals off or charge credits for them; brand refunds are always open.
  const gate = isCreator ? await gateActionFeature(profile.id, "creator.withdraw") : ({ ok: true, charged: 0 } as const);
  if (!gate.ok) return { error: gate.error };

  // One database call: checks again with the wallet locked, holds the amount
  // and records the request — all or nothing (migration 0115).
  const { data: request, error: rpcError } = await db.rpc("request_withdrawal", {
    p_profile: profile.id,
    p_amount: amount,
    p_fee: fee,
    p_min: minWithdrawal,
    p_hold_hours: PAYOUT_CHANGE_HOLD_HOURS,
  });
  if (rpcError || !request) {
    // Credits charged by the feature gate come back when nothing was requested.
    if (gate.charged > 0) {
      await db.from("credit_transactions").insert({
        profile_id: profile.id,
        type: "feature_refund",
        description: "Withdrawal wasn't requested — credits returned",
        amount: gate.charged,
        direction: "credit",
      });
    }
    // Before migration 0116 the database only accepts creators.
    if (!isCreator && /wd_not_creator/.test(rpcError?.message ?? "")) return { error: setupPending("Brand withdrawals need migration 0116_brand_withdrawals.sql.") };
    return { error: withdrawalErrorMessage(rpcError?.message ?? "", profile.country, minWithdrawal) };
  }

  await notifyAdmins({
    category: "payment",
    title: isCreator ? "New withdrawal request" : "New brand refund request",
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
  revalidateWallets();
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
// Trial of a membership plan (Admin → Membership Plans → Trial). Once per
// account, and only while no paid plan is running. A free trial without a card
// starts at once; a paid trial, or one that saves a card for auto-billing, goes
// through Stripe first (lib/plan-trial-billing.ts). Needs migration 0095 (0100
// for card trials).
// -----------------------------------------------------------------------
export type TrialActionState = { error?: string; success?: string; url?: string } | undefined;

export async function startPlanTrial(planId: string, _prev: TrialActionState, formData: FormData): Promise<TrialActionState> {
  const profile = await getCurrentProfile();
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host");
  const proto = h.get("x-forwarded-proto") ?? (/^(localhost|127\.0\.0\.1)(:|$)/.test(host ?? "") ? "http" : "https");
  const origin = host ? `${proto}://${host}` : (process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000").replace(/\/$/, "");
  const back = String(formData.get("return") ?? "");
  const path = /^\/[A-Za-z0-9/_-]*$/.test(back) ? back : `/${profile.account_type === "creator" ? "creator" : "brand"}/membership`;
  const res = await startTrial(profile, planId, { success: `${origin}${path}?stripe_session={CHECKOUT_SESSION_ID}`, cancel: `${origin}${path}?stripe_cancelled=1` });
  if ("url" in res) return { url: res.url };
  if ("error" in res) return { error: res.error };
  revalidatePath(`/${profile.account_type}/membership`);
  revalidatePath(`/${profile.account_type}/wallet`);
  revalidatePath("/brand", "layout");
  revalidatePath("/creator", "layout");
  return { success: res.success };
}

/** The member turns auto-billing of their running trial off (or back on). */
export async function toggleTrialAutoBilling(on: boolean): Promise<ActionState> {
  const profile = await getCurrentProfile();
  const res = await setTrialAutoBilling(profile.id, on);
  revalidatePath(`/${profile.account_type}/membership`);
  return "error" in res ? { error: res.error } : { success: res.success };
}
