import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { getCreditPackages } from "@/lib/platform-settings";
import { chargeCurrencyFor, fmtCurrencyLocalized } from "@/lib/currency";
import { activateMembership } from "@/lib/membership";
import { findCoupon, type RedeemedCoupon } from "@/lib/coupons";
import { getCheckoutSession } from "@/lib/stripe";
import type { Profile } from "@brandgills/shared";

// Hands over what a Stripe Checkout payment bought — wallet money, credits or a
// membership — exactly once. Called when the payer comes back from Stripe and
// by the Stripe webhook; whichever arrives first does the work, the other finds
// the payment already done. The session is always read back from Stripe (never
// trusted from the browser or the webhook body) and must match our payments row.
//
// Payments rows live in razorpay_payments (migration 0058, kept under its old
// name): order_id holds the Checkout Session id, payment_id the PaymentIntent,
// amount_paise the amount in the charge currency's minor unit.

export type FulfilResult = { error: string } | { success: string };

export async function fulfilCheckout(sessionId: string, expectProfileId?: string): Promise<FulfilResult> {
  const admin = createAdminClient();
  const { data: row } = await admin.from("razorpay_payments").select("*").eq("order_id", sessionId).maybeSingle();
  if (!row) return { error: "This payment wasn't found." };
  if (expectProfileId && row.profile_id !== expectProfileId) return { error: "This payment doesn't belong to your account." };
  if (row.status === "paid") return { success: "Payment already received — thank you." };

  const { data: profileRow } = await admin.from("profiles").select("*").eq("id", row.profile_id).maybeSingle();
  if (!profileRow) return { error: "The account for this payment wasn't found." };
  const profile = profileRow as Profile;

  let paymentRef = sessionId;
  try {
    const session = await getCheckoutSession(sessionId);
    // The currency is the one the server chose when it created the session (kept in its metadata).
    const expectedCurrency = session.metadata?.currency ?? chargeCurrencyFor(profile.country).code;
    if (session.amount_total !== Number(row.amount_paise) || (session.currency ?? "").toUpperCase() !== expectedCurrency.toUpperCase()) {
      return { error: "The payment doesn't match the order. Nothing was added." };
    }
    if (session.metadata?.profile_id !== row.profile_id) return { error: "The payment doesn't match the order. Nothing was added." };
    if (session.payment_status !== "paid") return { error: "The payment hasn't been completed. Nothing was added." };
    if (session.payment_intent) paymentRef = session.payment_intent;
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Couldn't confirm the payment with Stripe." };
  }

  // Flip created → paid in one conditional update: only one caller wins, so the credit below happens once.
  const { data: won } = await admin
    .from("razorpay_payments")
    .update({ status: "paid", payment_id: paymentRef, paid_at: new Date().toISOString() })
    .eq("id", row.id)
    .eq("status", "created")
    .select("id");
  if (!won?.length) return { success: "Payment already received — thank you." };

  const inr = Number(row.amount_inr);
  if (row.purpose === "wallet_topup") {
    const { error } = await admin.from("wallet_transactions").insert({
      profile_id: profile.id,
      type: "escrow_deposit",
      description: `Wallet top-up via Stripe (${paymentRef})`,
      amount: inr,
      direction: "credit",
    });
    if (error) return { error: `Payment received (${paymentRef}) but crediting failed: ${error.message}. Contact support.` };
    return { success: `${fmtCurrencyLocalized(inr, profile.country)} added to your wallet.` };
  }
  if (row.purpose === "credits") {
    const pkg = (await getCreditPackages()).find((p) => p.id === row.reference);
    const credits = pkg?.credits ?? 0;
    const { error } = await admin.from("credit_transactions").insert({
      profile_id: profile.id,
      type: "credit_purchase",
      description: `Purchased ${credits} credits via Stripe (${paymentRef})`,
      amount: credits,
      direction: "credit",
      price_inr: inr,
    });
    if (error) return { error: `Payment received (${paymentRef}) but crediting failed: ${error.message}. Contact support.` };
    return { success: `${credits} credits added to your account.` };
  }
  // Membership — the coupon the payment was started with is counted now that it is paid.
  let coupon: RedeemedCoupon | undefined;
  if (row.coupon_code) {
    const [found, { data: plan }] = await Promise.all([findCoupon(String(row.coupon_code)), admin.from("membership_plans").select("price_inr").eq("id", String(row.reference)).maybeSingle()]);
    if (found && plan) coupon = { id: found.id, code: found.code, originalInr: Number(plan.price_inr), discountInr: Math.max(0, Number(plan.price_inr) - inr) };
  }
  const res = await activateMembership(profile, String(row.reference), inr, paymentRef, coupon);
  if ("error" in res) return { error: `Payment received (${paymentRef}) but activating the plan failed: ${res.error} Contact support.` };
  return { success: res.success };
}
