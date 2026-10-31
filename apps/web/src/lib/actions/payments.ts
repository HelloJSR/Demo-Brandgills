"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { createAdminClient } from "@/lib/supabase/admin";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { getCreditPackages } from "@/lib/platform-settings";
import { chargeCurrencyFor, currencyForCountry, fmtCurrencyLocalized, localToInr } from "@/lib/currency";
import { activateMembership } from "@/lib/membership";
import { discounted, referralDiscountFor } from "@/lib/referral";
import { checkCoupon, normalizeCouponCode, type RedeemedCoupon } from "@/lib/coupons";
import { createCheckoutSession, stripeConfigured, stripeIsTest } from "@/lib/stripe";
import { fulfilCheckout } from "@/lib/payment-fulfil";
import { planFits } from "@/lib/plan-audience";

// Stripe Checkout for wallet top-ups, credit packs and memberships.
//   1. startPayment()   — works out the price on the SERVER (never trusts the
//                         browser), creates a Checkout Session and a payments row.
//   2. the browser goes to Stripe's payment page; Stripe sends it back here.
//   3. confirmPayment() — reads the session back from Stripe, checks amount,
//                         currency and status, then credits exactly once
//                         (lib/payment-fulfil.ts — the webhook uses it too).

export type PaymentPurpose = "wallet_topup" | "credits" | "membership";

export type StartPaymentResult =
  | { error: string }
  | { done: string }
  | { url: string };

export type ConfirmPaymentResult = { error: string } | { success: string };

// Stripe won't take less than about USD 0.50 in any currency.
const MIN_INR = 60;
const MAX_INR = 10_000_000;

type Profile = Awaited<ReturnType<typeof getCurrentProfile>>;

interface PricedOrder {
  amountInr: number;
  /** Shown on the Stripe payment page. */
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
 * What the card is charged: the user's own currency when we can charge it
 * (so Stripe's page shows the same amount as the summary), otherwise AED.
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
  /** What the card is charged, in the currency it is charged in; and the same in INR. */
  totalLocal: string;
  totalInr: string;
  /** The currency the card is charged in (AED when the user's own isn't supported). */
  chargeCurrency: string;
  chargedInDifferentCurrency: boolean;
  free: boolean;
  test: boolean;
  payer: string;
}
export type PreviewPaymentResult = { error: string } | PaymentSummary;

/** The "review your order" step: what is being bought and what will be charged. Creates nothing. */
export async function previewPayment(purpose: PaymentPurpose, reference: string, amountLocal?: number, couponCode?: string): Promise<PreviewPaymentResult> {
  if (!stripeConfigured()) return { error: "Online payments aren't set up yet." };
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
    chargeCurrency: charge.code,
    // True only when the user's own currency can't be charged and INR is used instead.
    chargedInDifferentCurrency: charge.code !== currencyForCountry(profile.country).code,
    free: amountInr <= 0,
    test: stripeIsTest(),
    payer: profile.full_name ?? profile.business_name ?? profile.username ?? "Your account",
  };
}

/** Where Stripe sends the payer back: the page they paid from (a plain path on this site, nothing else). */
async function returnUrls(returnPath: string | undefined) {
  const h = await headers();
  // The address the payer is actually on (a local server on any port, a preview URL or the live domain);
  // NEXT_PUBLIC_APP_URL only when the request doesn't say.
  const host = h.get("x-forwarded-host") ?? h.get("host");
  const proto = h.get("x-forwarded-proto") ?? (/^(localhost|127\.0\.0\.1)(:|$)/.test(host ?? "") ? "http" : "https");
  const origin = host ? `${proto}://${host}` : (process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000").replace(/\/$/, "");
  const path = returnPath && /^\/[A-Za-z0-9/_-]*$/.test(returnPath) ? returnPath : "/";
  return {
    success: `${origin}${path}?stripe_session={CHECKOUT_SESSION_ID}`,
    cancel: `${origin}${path}?stripe_cancelled=1`,
  };
}

export async function startPayment(purpose: PaymentPurpose, reference: string, amountLocal?: number, couponCode?: string, returnPath?: string): Promise<StartPaymentResult> {
  if (!stripeConfigured()) return { error: "Online payments aren't set up yet." };
  const profile = await getCurrentProfile();
  const admin = createAdminClient();

  const priced = await priceOrder(profile, purpose, reference, amountLocal, couponCode);
  if ("error" in priced) return priced;
  let amountInr = priced.amountInr;
  // A free plan needs no payment.
  if (priced.freePlanId) {
    const res = await activateMembership(profile, priced.freePlanId, priced.coupon ? 0 : undefined, undefined, priced.coupon);
    return "error" in res ? { error: res.error } : { done: res.success };
  }

  amountInr = Math.round(amountInr * 100) / 100;
  if (amountInr < MIN_INR) return { error: `The minimum payment is ${fmtCurrencyLocalized(MIN_INR, profile.country)}.` };
  if (amountInr > MAX_INR) return { error: "That amount is too large for one payment." };
  const charge = chargeFor(profile, { ...priced, amountInr });
  const urls = await returnUrls(returnPath);
  const key = `bg_${profile.id}_${purpose}_${reference}_${charge.minor}_${Date.now()}`;

  try {
    const session = await createCheckoutSession({
      amountMinor: charge.minor,
      currency: charge.code,
      name: `BrandGills — ${priced.description}`,
      description: priced.item,
      successUrl: urls.success,
      cancelUrl: urls.cancel,
      clientReferenceId: profile.id,
      metadata: { profile_id: profile.id, purpose, reference, currency: charge.code },
      idempotencyKey: key,
    });
    if (!session.url) return { error: "Couldn't open the payment page. Please try again." };
    const { error } = await admin.from("razorpay_payments").insert({
      profile_id: profile.id,
      purpose,
      reference,
      amount_inr: amountInr,
      amount_paise: charge.minor,
      order_id: session.id,
      // Only written when a coupon is used, so payments keep working before migration 0069 is run.
      ...(priced.coupon ? { coupon_code: priced.coupon.code } : {}),
    });
    if (error) {
      return { error: /razorpay_payments/.test(error.message) ? "Payments aren't ready yet (run migration 0058)." : error.message };
    }
    return { url: session.url };
  } catch (e) {
    return { error: e instanceof Error ? e.message.replace(/(?:sk|rk|pk|whsec)_(?:live|test)?_?[A-Za-z0-9]{8,}/g, "[hidden]") : "Couldn't start the payment." };
  }
}

/** The payer is back from Stripe: check the session with Stripe and hand over what they bought (once). */
export async function confirmPayment(sessionId: string): Promise<ConfirmPaymentResult> {
  const profile = await getCurrentProfile();
  if (!sessionId || !/^cs_[A-Za-z0-9_]+$/.test(sessionId)) return { error: "We couldn't verify this payment." };
  const res = await fulfilCheckout(sessionId, profile.id);
  revalidatePath(`/${profile.account_type}/wallet`);
  revalidatePath("/brand/campaigns");
  revalidatePath("/brand/dashboard");
  return res;
}
