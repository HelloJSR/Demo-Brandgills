import { revalidatePath } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { recordSaleWithOverrides } from "@/lib/sales-commission";
import { salesActivityFor } from "@/lib/sales-activity";
import { getPlatformSettings } from "@/lib/platform-settings";
import { recordRedemption, type RedeemedCoupon } from "@/lib/coupons";
import type { Profile } from "@brandgills/shared";
import { planFits } from "@/lib/plan-audience";
import { membershipPrice } from "@/lib/country-pricing";
import { parsePlanRef, periodSuffix } from "@/lib/plan-billing";
import { isTrialPlanName } from "@/lib/trial";

export type MembershipResult = { error: string } | { success: string };

// Membership plans are admin-defined (Admin → Membership Plans). Renewing an
// active plan extends it from its current expiry. Membership fields are
// privileged (users can't write them), so the activation goes through the
// service-role client after the checks below. For paid plans this is only
// called once the payment has been verified. `paidInr` is what was actually
// charged (after a referral discount or a coupon); it defaults to the plan
// price. `coupon` is the membership coupon that was applied, counted here.
// `paymentId` is the verified online payment, which confirms the referrer's
// commission straight away.
const DAY_MS = 86_400_000;

export interface PlanPurchase {
  plan_name: string;
  price_inr: number | string | null;
  upgrade_credit_inr?: number | string | null;
  starts_at: string;
  expires_at: string;
}

/**
 * Pro rata credit on an upgrade: the part of the current plan not used yet. A purchase is
 * worth what was paid plus any credit it already counted. Early renewals stack up, so every
 * purchase of the plan since the member moved to it counts. `purchases` runs newest first.
 */
export function unusedPlanValue(purchases: PlanPurchase[], fromPlan: string, now: number): { creditInr: number; daysLeft: number; planValueInr: number } {
  let credit = 0;
  let daysLeft = 0;
  let planValueInr = 0;
  for (const [i, row] of purchases.entries()) {
    if (row.plan_name !== fromPlan) break;
    const value = Number(row.price_inr ?? 0) + Number(row.upgrade_credit_inr ?? 0);
    if (i === 0) planValueInr = value;
    const start = new Date(row.starts_at).getTime();
    const end = new Date(row.expires_at).getTime();
    if (end <= now) break;
    const totalDays = Math.max(1, Math.round((end - start) / DAY_MS));
    const left = Math.min(totalDays, Math.ceil((end - Math.max(start, now)) / DAY_MS));
    credit += (value * left) / totalDays;
    daysLeft += left;
  }
  return { creditInr: Math.round(credit * 100) / 100, daysLeft, planValueInr };
}

/**
 * Moving to a dearer plan while one is active: the unused part of the current plan comes
 * off the price. The new plan starts on the purchase date, so days left don't carry over.
 * Moving to a plan worth the same or less gets no credit.
 */
export async function upgradeCreditFor(profile: Pick<Profile, "id" | "membership_plan" | "membership_expires_at">, planName: string, listPriceInr: number): Promise<{ creditInr: number; fromPlan: string; daysLeft: number } | null> {
  const fromPlan = profile.membership_plan;
  if (!fromPlan || fromPlan === planName) return null;
  if (!profile.membership_expires_at || new Date(profile.membership_expires_at).getTime() <= Date.now()) return null;
  // "*": upgrade_credit_inr only exists once migration 0082 has been run.
  const { data } = await createAdminClient().from("membership_subscriptions").select("*").eq("profile_id", profile.id).order("created_at", { ascending: false }).limit(50);
  const unused = unusedPlanValue((data ?? []) as PlanPurchase[], fromPlan, Date.now());
  if (!(unused.creditInr > 0) || listPriceInr <= unused.planValueInr) return null;
  return { creditInr: unused.creditInr, fromPlan, daysLeft: unused.daysLeft };
}

/**
 * Activates a plan. `planRefOrId` is the plan id, or "<id>:monthly / :quarterly / :yearly"
 * for one billing period (its days, price and credits: lib/plan-billing.ts).
 */
export async function activateMembership(profile: Profile, planRefOrId: string, paidInr?: number, paymentId?: string, coupon?: RedeemedCoupon): Promise<MembershipResult> {
  const admin = createAdminClient();
  const { planId, period } = parsePlanRef(planRefOrId);

  // "*": price_yearly_inr only exists once migration 0096 has been run.
  const { data: plan } = await admin.from("membership_plans").select("*").eq("id", planId).maybeSingle();
  if (!plan || !plan.active) return { error: "This plan isn't available." };
  const audienceOk = planFits(plan, profile);
  if (!audienceOk) return { error: "This plan isn't available for your account type." };
  const priced = await membershipPrice(plan, profile.country, period);
  const option = priced.option;
  if (!option) return { error: "This plan isn't sold for that billing period any more." };
  const days = option.days;
  const creditsIncluded = option.credits;
  const suffix = periodSuffix(option.period, option.days);

  const listPrice = priced.priceInr;
  const upgrade = await upgradeCreditFor(profile, plan.name, listPrice);
  const dueInr = Math.max(0, listPrice - (upgrade?.creditInr ?? 0));
  const price = paidInr ?? dueInr;
  // Paid amounts are rounded to two decimals, so a hair under the amount due is still the amount due.
  const discountedSale = price < dueInr - 0.01;
  const now = Date.now();
  const currentExpiry = profile.membership_expires_at ? new Date(profile.membership_expires_at).getTime() : 0;
  const renewing = profile.membership_plan === plan.name && currentExpiry > now;
  const startsAt = new Date(renewing ? currentExpiry : now);
  const expiresAt = new Date(startsAt.getTime() + days * 86_400_000);

  const { error } = await admin.from("profiles").update({ membership_plan: plan.name, membership_expires_at: expiresAt.toISOString() }).eq("id", profile.id);
  if (error) return { error: error.message };

  const subscription = {
    profile_id: profile.id,
    plan_id: plan.id,
    plan_name: plan.name,
    price_inr: price,
    starts_at: startsAt.toISOString(),
    expires_at: expiresAt.toISOString(),
    source: "self",
  };
  const withCredit: Record<string, unknown> = upgrade ? { ...subscription, upgrade_credit_inr: upgrade.creditInr } : subscription;
  const { error: subError } = await admin.from("membership_subscriptions").insert(withCredit);
  // Before migration 0082 the purchase is still recorded, just without the credit.
  if (subError && upgrade) await admin.from("membership_subscriptions").insert(subscription);

  if (creditsIncluded > 0) {
    await admin.from("credit_transactions").insert({
      profile_id: profile.id,
      type: "membership_credits",
      description: `${plan.name} membership${suffix} — included credits`,
      amount: creditsIncluded,
      direction: "credit",
    });
  }

  if (coupon) await recordRedemption(profile.id, coupon, { id: plan.id, name: plan.name }, price, paymentId);

  // Sales referral attribution (proposal §4.22): a membership bought by a
  // user who signed up through a sales member's link is credited to them.
  // The referrer's sponsors up the chain earn their team overrides too.
  if (profile.referred_by && price > 0) {
    const { data: referrer } = await admin.from("profiles").select("account_type").eq("id", profile.referred_by).maybeSingle();
    // Renewals are recurring commission: the admin's recurring %, and only while the member stays active.
    const settings = renewing ? await getPlatformSettings() : null;
    const recurringPct = settings ? Math.max(0, Number(settings.sales.recurring_commission_pct) || 0) : null;
    const keepsRecurring = !renewing || (recurringPct! > 0 && (await salesActivityFor(profile.referred_by, settings!)).active);
    if (referrer?.account_type === "sales" && keepsRecurring) {
      await recordSaleWithOverrides({
        ...(renewing ? { commissionPct: recurringPct } : {}),
        salesId: profile.referred_by,
        customerId: profile.id,
        source: "platform",
        itemType: profile.account_type === "creator" ? "creator_membership" : "brand_membership",
        itemLabel: `${plan.name} membership${option.period === "custom" ? ` · ${option.days} days` : option.period ? ` · ${option.period}` : ""}${renewing ? " (renewal)" : upgrade ? ` (upgrade from ${upgrade.fromPlan})` : ""}${discountedSale ? (coupon ? ` · coupon ${coupon.code}` : " · referral discount") : ""}`,
        saleAmount: price,
        paymentVerified: !!paymentId,
        note: paymentId ? `Paid online (${paymentId})` : null,
      });
    }
  }

  revalidatePath(`/${profile.account_type}/wallet`);
  // A brand's campaign form opens once it has a plan.
  revalidatePath("/brand/campaigns");
  revalidatePath("/brand/campaigns/new");
  return { success: renewing ? `${plan.name} renewed until ${expiresAt.toLocaleDateString("en-IN")}.` : `${plan.name} is now active.` };
}

/**
 * Can this account start a plan's free trial? Once per person (any plan), and
 * not while a paid plan is running. Once per person: this account, or another
 * account with the same mobile, the same email (ignoring +tags and Gmail dots)
 * or, once the card is known, the same card (migration 0111). Someone on the
 * sign-up trial (Admin → Trial Version) may still switch to a plan's trial.
 * False before migration 0095.
 */
export async function planTrialEligibility(profile: Pick<Profile, "id" | "membership_plan" | "membership_expires_at">, cardFingerprint?: string | null): Promise<{ ok: true } | { ok: false; why: string }> {
  const admin = createAdminClient();
  const { count, error } = await admin.from("membership_subscriptions").select("id", { count: "exact", head: true }).eq("profile_id", profile.id).eq("is_trial", true);
  if (error) return { ok: false, why: "Free trials aren't switched on yet." };
  if (count) return { ok: false, why: "You've already used your free trial. Choose a plan to keep going." };
  // The same person on another account (before migration 0111 the check is skipped).
  const { data: taken } = await admin.rpc("plan_trial_taken_by", { p_profile_id: profile.id, p_card_fingerprint: cardFingerprint ?? null });
  if (taken === "card") return { ok: false, why: "This card has already been used for a free trial. Choose a plan to keep going." };
  if (taken) return { ok: false, why: "A free trial has already been used with these details. Choose a plan to keep going." };
  const running = !!profile.membership_plan && !!profile.membership_expires_at && new Date(profile.membership_expires_at).getTime() > Date.now();
  if (running && !isTrialPlanName(profile.membership_plan)) return { ok: false, why: "Your plan is still running, so a free trial isn't needed." };
  return { ok: true };
}

/** True when the member's current plan came from a plan's free trial. */
export async function onPlanTrial(profile: Pick<Profile, "id" | "membership_plan" | "membership_expires_at">): Promise<boolean> {
  if (!profile.membership_plan || !profile.membership_expires_at || new Date(profile.membership_expires_at).getTime() <= Date.now()) return false;
  const { data, error } = await createAdminClient().from("membership_subscriptions").select("is_trial, plan_name, expires_at").eq("profile_id", profile.id).order("created_at", { ascending: false }).limit(1).maybeSingle();
  if (error || !data) return false;
  return !!data.is_trial && data.plan_name === profile.membership_plan;
}
