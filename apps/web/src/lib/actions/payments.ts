"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { createAdminClient } from "@/lib/supabase/admin";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { getCreditPackages } from "@/lib/platform-settings";
import { MIN_CHARGE_INR, chargeCurrencyFor, currencyForCountry, fmtCurrencyLocalized, localToInr } from "@/lib/currency";
import { countryPrice, membershipPrice } from "@/lib/country-pricing";
import { billingLabel, parsePlanRef, periodSuffix, planRef } from "@/lib/plan-billing";
import { activateMembership, upgradeCreditFor } from "@/lib/membership";
import { applyReferralDiscount, referralDiscountFor } from "@/lib/referral";
import { checkCoupon, listCheckoutOffers, normalizeCouponCode, type CheckoutOffer, type RedeemedCoupon } from "@/lib/coupons";
import { createCheckoutSession, stripeConfigured, stripeIsTest } from "@/lib/stripe";
import { fulfilCheckout } from "@/lib/payment-fulfil";
import { planFits } from "@/lib/plan-audience";
import { fmtDate } from "@/lib/format";
import { setupPending } from "@/lib/setup-pending";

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

const MIN_INR = MIN_CHARGE_INR;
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
  /** A plain sentence shown under the total. */
  notice?: string;
  /** Part of the price was already paid for the plan being upgraded from. */
  upgraded?: boolean;
  /** Charged exactly, in the user's own currency: a wallet top-up as typed, or a country's own price with no discount. */
  typedLocal?: number;
  /** Membership: the plan and its price in the member's country, for the checkout offers. */
  offerPlan?: { id: string; name: string; priceInr: number };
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
    const price = await countryPrice("credits", pkg.id, Number(pkg.priceInr), profile.country);
    if (price.hidden) return { error: "This credit package isn't available in your country." };
    return {
      amountInr: price.priceInr,
      typedLocal: price.local ?? undefined,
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
    // "<planId>" or "<planId>:monthly|quarterly|yearly" (lib/plan-billing.ts).
    const { planId, period } = parsePlanRef(reference);
    // "*": price_yearly_inr only exists once migration 0096 has been run.
    const { data: plan } = await admin.from("membership_plans").select("*").eq("id", planId).maybeSingle();
    if (!plan || !plan.active) return { error: "This plan isn't available." };
    const audienceOk = planFits(plan, profile);
    if (!audienceOk) return { error: "This plan isn't available for your account type." };
    const price = await membershipPrice(plan, profile.country, period);
    const option = price.option;
    if (!option) return { error: "This plan isn't sold for that billing period any more. Pick another option." };
    const days = option.days;
    const creditsIncluded = option.credits;
    // Someone already on a plan can still renew it after it is hidden in their country.
    if (price.hidden && profile.membership_plan !== plan.name) return { error: "This plan isn't available in your country." };
    // The same dates activateMembership() sets: renewing the plan that is still running adds
    // the new period after its current end date; anything else starts today.
    const now = Date.now();
    const currentEnd = profile.membership_expires_at ? new Date(profile.membership_expires_at).getTime() : 0;
    const renewing = profile.membership_plan === plan.name && currentEnd > now;
    const startsAt = renewing ? currentEnd : now;
    const endsAt = startsAt + days * 86_400_000;
    const lines = [
      { label: "Plan", value: plan.name },
      { label: "Billing", value: billingLabel(option.period, days) },
      { label: "Valid for", value: `${days} days` },
      ...(renewing ? [{ label: "Current plan ends", value: fmtDate(new Date(currentEnd)) }] : []),
      { label: renewing ? "Renewal starts" : "Starts", value: renewing ? fmtDate(new Date(startsAt)) : `Today, ${fmtDate(new Date(startsAt))}` },
      { label: "Expires on", value: fmtDate(new Date(endsAt)) },
    ];
    // The plan's own offer (Admin → plan → Discount): the full price and what comes off it.
    if (price.listInr > price.priceInr) {
      lines.push({ label: "Regular price", value: fmtCurrencyLocalized(price.listInr, profile.country) });
      lines.push({ label: `Offer${option.discountPct ? ` (${option.discountPct}% off)` : ""}`, value: `−${fmtCurrencyLocalized(price.listInr - price.priceInr, profile.country)}` });
    }
    if (creditsIncluded > 0) lines.push({ label: "Credits included", value: creditsIncluded.toLocaleString("en-IN") });
    let amountInr = price.priceInr;
    // A membership coupon (Admin → Membership Coupons). It replaces the referral discount: the member gets one or the other.
    let coupon: RedeemedCoupon | undefined;
    if (normalizeCouponCode(couponCode)) {
      const check = await checkCoupon(profile, String(couponCode), { ...plan, price_inr: price.priceInr });
      if (!check.ok) return { error: check.error };
      coupon = { id: check.coupon.id, code: check.coupon.code, originalInr: check.originalInr, discountInr: check.discountInr };
      lines.push({ label: "Plan price", value: fmtCurrencyLocalized(amountInr, profile.country) });
      lines.push({ label: `Coupon ${check.coupon.code}`, value: `−${fmtCurrencyLocalized(check.discountInr, profile.country)}` });
      amountInr = check.finalInr;
    }
    // Referral discount on a referred client's first paid membership.
    const referral = !coupon && amountInr > 0 ? await referralDiscountFor(profile) : null;
    if (referral) {
      const after = applyReferralDiscount(amountInr, referral);
      lines.push({ label: "Plan price", value: fmtCurrencyLocalized(amountInr, profile.country) });
      lines.push({ label: `Referral discount (${referral.kind === "percent" ? `${referral.pct}% · ` : ""}code ${referral.code})`, value: `−${fmtCurrencyLocalized(amountInr - after, profile.country)}` });
      amountInr = after;
    }
    // Upgrading: the unused part of the current plan comes off. The new plan starts today; days left don't carry over.
    const upgrade = await upgradeCreditFor(profile, plan.name, price.priceInr);
    if (upgrade) {
      if (!coupon && !referral) lines.push({ label: "Plan price", value: fmtCurrencyLocalized(amountInr, profile.country) });
      lines.push({ label: `Unused ${upgrade.fromPlan} (${upgrade.daysLeft} day${upgrade.daysLeft === 1 ? "" : "s"} left)`, value: `−${fmtCurrencyLocalized(upgrade.creditInr, profile.country)}` });
      amountInr = Math.max(0, amountInr - upgrade.creditInr);
    }
    return {
      amountInr,
      notice: upgrade
        ? `Your new plan starts today and runs for ${days} days. The unused part of ${upgrade.fromPlan} has been taken off the price.`
        : renewing
          ? `You're renewing early, so you lose no days: your current plan runs until ${fmtDate(new Date(currentEnd))} and this renewal continues it until ${fmtDate(new Date(endsAt))}.${creditsIncluded > 0 ? ` The ${creditsIncluded.toLocaleString("en-IN")} credits are added today and can be used until ${fmtDate(new Date(endsAt))}.` : ""}`
          : undefined,
      upgraded: !!upgrade,
      description: `${plan.name} membership${periodSuffix(option.period, days)}`,
      item: `${plan.name} membership${periodSuffix(option.period, days)}`,
      kind: "Membership",
      lines,
      freePlanId: amountInr <= 0 ? planRef(plan.id, period) : undefined,
      coupon,
      typedLocal: amountInr === price.priceInr ? (price.local ?? undefined) : undefined,
      offerPlan: { id: plan.id, name: plan.name, priceInr: price.priceInr },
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
  notice?: string;
  free: boolean;
  test: boolean;
  payer: string;
  /** Membership: coupons the admin shows at checkout for this member and plan. */
  offers?: CheckoutOffer[];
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
  const offers = priced.offerPlan ? await listCheckoutOffers(profile, priced.offerPlan).catch(() => []) : [];
  return {
    kind: priced.kind,
    item: priced.item,
    lines: priced.lines,
    // What the card is charged, in the currency it is charged in.
    totalLocal: charge.display,
    totalInr: fmtCurrencyLocalized(amountInr, "IN"),
    chargeCurrency: charge.code,
    // True only when the user's own currency can't be charged and AED is used instead.
    chargedInDifferentCurrency: charge.code !== currencyForCountry(profile.country).code,
    notice: priced.notice,
    free: amountInr <= 0,
    test: stripeIsTest(),
    payer: profile.full_name ?? profile.business_name ?? profile.username ?? "Your account",
    offers,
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
    const res = await activateMembership(profile, priced.freePlanId, priced.coupon || priced.upgraded ? 0 : undefined, undefined, priced.coupon);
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
      return { error: /razorpay_payments/.test(error.message) ? setupPending("Payments aren't ready yet (run migration 0058).") : error.message };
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
