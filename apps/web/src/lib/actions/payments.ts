"use server";

import { revalidatePath } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { getCreditPackages } from "@/lib/platform-settings";
import { fmtCurrencyLocalized, localToInr } from "@/lib/currency";
import { activateMembership } from "@/lib/membership";
import {
  captureRazorpayPayment,
  createRazorpayOrder,
  getRazorpayPayment,
  razorpayConfigured,
  razorpayIsTest,
  razorpayKeyId,
  verifyCheckoutSignature,
} from "@/lib/razorpay";

// Razorpay checkout for wallet top-ups, credit packs and memberships.
//   1. startPayment()   — works out the price on the SERVER (never trusts the
//                         browser), creates a Razorpay order and a payments row.
//   2. the browser opens Razorpay Checkout with that order.
//   3. confirmPayment() — verifies the signature, asks Razorpay for the payment,
//                         checks amount and status, then credits exactly once.

export type PaymentPurpose = "wallet_topup" | "credits" | "membership";

export type StartPaymentResult =
  | { error: string }
  | { done: string }
  | { orderId: string; amountPaise: number; keyId: string; title: string; description: string; test: boolean; prefill: { name?: string; contact?: string } };

export type ConfirmPaymentResult = { error: string } | { success: string };

const MIN_INR = 1;
const MAX_INR = 10_000_000;

export async function startPayment(purpose: PaymentPurpose, reference: string, amountLocal?: number): Promise<StartPaymentResult> {
  if (!razorpayConfigured()) return { error: "Online payments aren't set up yet." };
  const profile = await getCurrentProfile();
  const admin = createAdminClient();

  let amountInr = 0;
  let description = "";
  if (purpose === "wallet_topup") {
    if (profile.account_type !== "brand" && profile.account_type !== "agency") return { error: "Only brand accounts can top up the wallet." };
    if (!amountLocal || !(amountLocal > 0)) return { error: "Enter a valid amount." };
    amountInr = localToInr(amountLocal, profile.country);
    description = "Wallet top-up";
  } else if (purpose === "credits") {
    const pkg = (await getCreditPackages()).find((p) => p.id === reference);
    if (!pkg) return { error: "Select a credit package." };
    amountInr = Number(pkg.priceInr);
    description = `${pkg.credits} credits`;
  } else if (purpose === "membership") {
    const { data: plan } = await admin.from("membership_plans").select("id, name, audience, price_inr, active").eq("id", reference).maybeSingle();
    if (!plan || !plan.active) return { error: "This plan isn't available." };
    const audienceOk = plan.audience === "all" || (plan.audience === "creator" ? profile.account_type === "creator" : profile.account_type === "brand" || profile.account_type === "agency");
    if (!audienceOk) return { error: "This plan isn't available for your account type." };
    amountInr = Number(plan.price_inr);
    description = `${plan.name} membership`;
    // A free plan needs no payment.
    if (amountInr <= 0) {
      const res = await activateMembership(profile, reference);
      return "error" in res ? { error: res.error } : { done: res.success };
    }
  } else {
    return { error: "Unknown payment type." };
  }

  amountInr = Math.round(amountInr * 100) / 100;
  if (amountInr < MIN_INR) return { error: `The minimum payment is ${fmtCurrencyLocalized(MIN_INR, profile.country)}.` };
  if (amountInr > MAX_INR) return { error: "That amount is too large for one payment." };
  const amountPaise = Math.round(amountInr * 100);

  try {
    const order = await createRazorpayOrder(amountPaise, `bg_${profile.id.slice(0, 8)}_${Date.now()}`, { profile_id: profile.id, purpose, reference });
    const { error } = await admin.from("razorpay_payments").insert({
      profile_id: profile.id,
      purpose,
      reference,
      amount_inr: amountInr,
      amount_paise: amountPaise,
      order_id: order.id,
    });
    if (error) {
      return { error: /razorpay_payments/.test(error.message) ? "Payments aren't ready yet (run migration 0058)." : error.message };
    }
    return {
      orderId: order.id,
      amountPaise,
      keyId: razorpayKeyId(),
      title: "BrandGills",
      description,
      test: razorpayIsTest(),
      prefill: { name: profile.full_name ?? profile.business_name ?? undefined, contact: profile.mobile ?? undefined },
    };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Couldn't start the payment." };
  }
}

export async function confirmPayment(input: { orderId: string; paymentId: string; signature: string }): Promise<ConfirmPaymentResult> {
  const profile = await getCurrentProfile();
  const admin = createAdminClient();
  const { orderId, paymentId, signature } = input;

  if (!orderId || !paymentId || !signature || !verifyCheckoutSignature(orderId, paymentId, signature)) {
    return { error: "We couldn't verify this payment. If money was deducted it will be refunded by Razorpay." };
  }

  const { data: row } = await admin.from("razorpay_payments").select("*").eq("order_id", orderId).eq("profile_id", profile.id).maybeSingle();
  if (!row) return { error: "This payment doesn't belong to your account." };
  if (row.status === "paid") return { success: "Payment already received — thank you." };

  try {
    let payment = await getRazorpayPayment(paymentId);
    if (payment.order_id !== orderId || payment.amount !== Number(row.amount_paise) || payment.currency !== "INR") {
      return { error: "The payment doesn't match the order. Nothing was added." };
    }
    if (payment.status === "authorized") payment = await captureRazorpayPayment(paymentId, Number(row.amount_paise));
    if (payment.status !== "captured") return { error: "The payment hasn't been completed. Nothing was added." };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Couldn't confirm the payment with Razorpay." };
  }

  // Flip created → paid in one conditional update: only one request wins, so the credit below happens once.
  const { data: won } = await admin
    .from("razorpay_payments")
    .update({ status: "paid", payment_id: paymentId, paid_at: new Date().toISOString() })
    .eq("id", row.id)
    .eq("status", "created")
    .select("id");
  if (!won?.length) return { success: "Payment already received — thank you." };

  const inr = Number(row.amount_inr);
  let message = "";
  if (row.purpose === "wallet_topup") {
    const { error } = await admin.from("wallet_transactions").insert({
      profile_id: profile.id,
      type: "escrow_deposit",
      description: `Wallet top-up via Razorpay (${paymentId})`,
      amount: inr,
      direction: "credit",
    });
    if (error) return { error: `Payment received (${paymentId}) but crediting failed: ${error.message}. Contact support.` };
    message = `${fmtCurrencyLocalized(inr, profile.country)} added to your wallet.`;
  } else if (row.purpose === "credits") {
    const pkg = (await getCreditPackages()).find((p) => p.id === row.reference);
    const credits = pkg?.credits ?? 0;
    const { error } = await admin.from("credit_transactions").insert({
      profile_id: profile.id,
      type: "credit_purchase",
      description: `Purchased ${credits} credits via Razorpay (${paymentId})`,
      amount: credits,
      direction: "credit",
      price_inr: inr,
    });
    if (error) return { error: `Payment received (${paymentId}) but crediting failed: ${error.message}. Contact support.` };
    message = `${credits} credits added to your account.`;
  } else {
    const res = await activateMembership(profile, String(row.reference));
    if ("error" in res) return { error: `Payment received (${paymentId}) but activating the plan failed: ${res.error} Contact support.` };
    message = res.success;
  }

  revalidatePath(`/${profile.account_type}/wallet`);
  revalidatePath("/brand/campaigns");
  revalidatePath("/brand/dashboard");
  return { success: message };
}
