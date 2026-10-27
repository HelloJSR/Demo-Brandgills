"use server";

import { revalidatePath } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { getCreditPackages } from "@/lib/platform-settings";
import { chargeCurrencyFor, currencyForCountry, fmtCurrencyLocalized, localToInr } from "@/lib/currency";
import { activateMembership } from "@/lib/membership";
import { discounted, referralDiscountFor } from "@/lib/referral";
import { checkCoupon, findCoupon, normalizeCouponCode, type RedeemedCoupon } from "@/lib/coupons";
import {
  captureRazorpayPayment,
  createRazorpayOrder,
  getRazorpayPayment,
  razorpayConfigured,
  razorpayIsTest,
  razorpayKeyId,
  verifyCheckoutSignature,
} from "@/lib/razorpay";
import { planFits } from "@/lib/plan-audience";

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
  | { orderId: string; amountPaise: number; currency: string; keyId: string; title: string; description: string; test: boolean; prefill: { name?: string; contact?: string } };

export type ConfirmPaymentResult = { error: string } | { success: string };

const MIN_INR = 1;
const MAX_INR = 10_000_000;

type Profile = Awaited<ReturnType<typeof getCurrentProfile>>;

interface PricedOrder {
  amountInr: number;
  /** Shown in the Razorpay window. */
  description: string;
  /** Short name of what is being bought, for the summary. */
  item: string;
  kind: string;
  lines: { label: string; value: string }[];
  /** A free plan (or a coupon that covers all of it): nothing to pay, activate it straight away. */
  freePlanId?: string;
  /** The membership coupon applied, counted once the plan is active. */
  coupon?: RedeemedCoupon;
  /** Wallet top-ups charge exactly what the user typed, in their own currency. */
  typedLocal?: number;
}

// Works out what is being bought and what it costs — always on the server, so
// the summary the user confirms and the amount charged come from one place.
async function priceOrder(profile: Profile, purpose: PaymentPurpose, reference: string, amountLocal?: number, couponCode?: string): Promise<{ error: string } | PricedOrder> {
  const admin = createAdminClient();
  if (purpose === "wallet_topup") {
    if (profile.account_type !== "brand" && profile.account_type !== "agency") return { error: "Only brand accounts can top up the wallet." };
    if (!amountLocal || !(amountLocal > 0)) return { error: "Enter a valid amount." };
    const amountInr = localToInr(amountLocal, profile.country);
    return {
      amountInr,
      description: "Wallet top-up",
      typedLocal: amountLocal,
      item: "Wallet top-up",
      kind: "Wallet",
      lines: [
        { label: "Amount added to wallet", value: fmtCurrencyLocalized(amountInr, profile.country) },
        { label: "Use it for", value: "Campaign payments & escrow" },
      ],
    };
  }
  if (purpose === "credits") {
    const pkg = (await getCreditPackages()).find((p) => p.id === reference);
    if (!pkg) return { error: "Select a credit package." };
    if (!planFits({ audience: pkg.audience ?? "all" }, profile)) return { error: "This credit package isn't available for your account type." };
    return {
      amountInr: Number(pkg.priceInr),
      description: `${pkg.credits} credits`,
      item: `${pkg.credits} credits`,
      kind: "Credit pack",
      lines: [
        { label: "Package", value: pkg.label },
        { label: "Credits you get", value: String(pkg.credits) },
      ],
    };
  }
  if (purpose === "membership") {
    const { data: plan } = await admin.from("membership_plans").select("id, name, audience, price_inr, duration_days, credits_included, active").eq("id", reference).maybeSingle();
    if (!plan || !plan.active) return { error: "This plan isn't available." };
    const audienceOk = planFits(plan, profile);
    if (!audienceOk) return { error: "This plan isn't available for your account type." };
    const lines = [
      { label: "Plan", value: plan.name },
      { label: "Valid for", value: `${plan.duration_days} days` },
    ];
    if (Number(plan.credits_included) > 0) lines.push({ label: "Credits included", value: String(plan.credits_included) });
    let amountInr = Number(plan.price_inr);
    // A membership coupon (Admin → Membership Coupons). It replaces the referral discount: the member gets one or the other.
    let coupon: RedeemedCoupon | undefined;
    if (normalizeCouponCode(couponCode)) {
      const check = await checkCoupon(profile, String(couponCode), plan);
      if (!check.ok) return { error: check.error };
      coupon = { id: check.coupon.id, code: check.coupon.code, originalInr: check.originalInr, discountInr: check.discountInr };
      lines.push({ label: "Plan price", value: fmtCurrencyLocalized(amountInr, profile.country) });
      lines.push({ label: `Coupon ${check.coupon.code}`, value: `−${fmtCurrencyLocalized(check.discountInr, profile.country)}` });
      amountInr = check.finalInr;
    }
    // Referral discount on a referred client's first paid membership.
    const referral = !coupon && amountInr > 0 ? await referralDiscountFor(profile) : null;
    if (referral) {
      const after = discounted(amountInr, referral.pct);
      lines.push({ label: "Plan price", value: fmtCurrencyLocalized(amountInr, profile.country) });
      lines.push({ label: `Referral discount (${referral.pct}% · code ${referral.code})`, value: `−${fmtCurrencyLocalized(amountInr - after, profile.country)}` });
      amountInr = after;
    }
    return {
      amountInr,
      description: `${plan.name} membership`,
      item: `${plan.name} membership`,
      kind: "Membership",
      lines,
      freePlanId: amountInr <= 0 ? plan.id : undefined,
      coupon,
    };
  }
  return { error: "Unknown payment type." };
}

/**
 * What the card is charged: the user's own currency when Razorpay supports it
 * (so the Razorpay window shows the same amount as the summary), otherwise INR.
 * `amountInr` is always what gets credited / recorded.
 */
function chargeFor(profile: Profile, priced: PricedOrder) {
  const cur = chargeCurrencyFor(profile.country);
  const major = priced.typedLocal && cur.code === currencyForCountry(profile.country).code ? priced.typedLocal : priced.amountInr * cur.perInr;
  const minor = Math.round(major * 100);
  const display = `${cur.symbol}${(minor / 100).toLocaleString(cur.locale, { minimumFractionDigits: cur.decimals, maximumFractionDigits: 2 })}`;
  return { code: cur.code, minor, display };
}

export interface PaymentSummary {
  kind: string;
  item: string;
  lines: { label: string; value: string }[];
  /** Total in the user's own currency, and in INR (what the card is charged). */
  totalLocal: string;
  totalInr: string;
  chargedInDifferentCurrency: boolean;
  free: boolean;
  test: boolean;
  payer: string;
}
export type PreviewPaymentResult = { error: string } | PaymentSummary;

/** The "review your order" step: what is being bought and what will be charged. Creates nothing. */
export async function previewPayment(purpose: PaymentPurpose, reference: string, amountLocal?: number, couponCode?: string): Promise<PreviewPaymentResult> {
  if (!razorpayConfigured()) return { error: "Online payments aren't set up yet." };
  const profile = await getCurrentProfile();
  const priced = await priceOrder(profile, purpose, reference, amountLocal, couponCode);
  if ("error" in priced) return priced;

  const amountInr = Math.round(priced.amountInr * 100) / 100;
  if (amountInr > 0 && amountInr < MIN_INR) return { error: `The minimum payment is ${fmtCurrencyLocalized(MIN_INR, profile.country)}.` };
  if (amountInr > MAX_INR) return { error: "That amount is too large for one payment." };

  const charge = chargeFor(profile, priced);
  return {
    kind: priced.kind,
    item: priced.item,
    lines: priced.lines,
    // What the card is charged, in the currency it is charged in.
    totalLocal: charge.display,
    totalInr: fmtCurrencyLocalized(amountInr, "IN"),
    // True only when the user's own currency can't be charged and INR is used instead.
    chargedInDifferentCurrency: charge.code !== currencyForCountry(profile.country).code,
    free: amountInr <= 0,
    test: razorpayIsTest(),
    payer: profile.full_name ?? profile.business_name ?? profile.username ?? "Your account",
  };
}

export async function startPayment(purpose: PaymentPurpose, reference: string, amountLocal?: number, couponCode?: string): Promise<StartPaymentResult> {
  if (!razorpayConfigured()) return { error: "Online payments aren't set up yet." };
  const profile = await getCurrentProfile();
  const admin = createAdminClient();

  const priced = await priceOrder(profile, purpose, reference, amountLocal, couponCode);
  if ("error" in priced) return priced;
  let amountInr = priced.amountInr;
  const description = priced.description;
  // A free plan needs no payment.
  if (priced.freePlanId) {
    const res = await activateMembership(profile, priced.freePlanId, priced.coupon ? 0 : undefined, undefined, priced.coupon);
    return "error" in res ? { error: res.error } : { done: res.success };
  }

  amountInr = Math.round(amountInr * 100) / 100;
  if (amountInr < MIN_INR) return { error: `The minimum payment is ${fmtCurrencyLocalized(MIN_INR, profile.country)}.` };
  if (amountInr > MAX_INR) return { error: "That amount is too large for one payment." };
  const charge = chargeFor(profile, { ...priced, amountInr });
  const amountPaise = charge.minor;

  try {
    const order = await createRazorpayOrder(amountPaise, `bg_${profile.id.slice(0, 8)}_${Date.now()}`, { profile_id: profile.id, purpose, reference, currency: charge.code }, charge.code);
    const { error } = await admin.from("razorpay_payments").insert({
      profile_id: profile.id,
      purpose,
      reference,
      amount_inr: amountInr,
      amount_paise: amountPaise,
      order_id: order.id,
      // Only written when a coupon is used, so payments keep working before migration 0069 is run.
      ...(priced.coupon ? { coupon_code: priced.coupon.code } : {}),
    });
    if (error) {
      return { error: /razorpay_payments/.test(error.message) ? "Payments aren't ready yet (run migration 0058)." : error.message };
    }
    return {
      orderId: order.id,
      amountPaise,
      currency: charge.code,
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
    const chargeCode = chargeCurrencyFor(profile.country).code;
    if (payment.order_id !== orderId || payment.amount !== Number(row.amount_paise) || payment.currency !== chargeCode) {
      return { error: "The payment doesn't match the order. Nothing was added." };
    }
    if (payment.status === "authorized") payment = await captureRazorpayPayment(paymentId, Number(row.amount_paise), chargeCode);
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
    // The coupon the payment was started with, counted now that it is paid.
    let coupon: RedeemedCoupon | undefined;
    if (row.coupon_code) {
      const [found, { data: plan }] = await Promise.all([findCoupon(String(row.coupon_code)), admin.from("membership_plans").select("price_inr").eq("id", String(row.reference)).maybeSingle()]);
      if (found && plan) coupon = { id: found.id, code: found.code, originalInr: Number(plan.price_inr), discountInr: Math.max(0, Number(plan.price_inr) - inr) };
    }
    const res = await activateMembership(profile, String(row.reference), inr, paymentId, coupon);
    if ("error" in res) return { error: `Payment received (${paymentId}) but activating the plan failed: ${res.error} Contact support.` };
    message = res.success;
  }

  revalidatePath(`/${profile.account_type}/wallet`);
  revalidatePath("/brand/campaigns");
  revalidatePath("/brand/dashboard");
  return { success: message };
}
