import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { membershipPrice } from "@/lib/country-pricing";
import { chargeCurrencyFor, currencyForCountry, fmtCurrencyLocalized, MIN_CHARGE_INR } from "@/lib/currency";
import { activateMembership, planTrialEligibility } from "@/lib/membership";
import { planFits } from "@/lib/plan-audience";
import { notifyProfile } from "@/lib/notify";
import { chargeSavedCard, createCustomer, getCardFingerprint, createTrialCheckout, getCheckoutSession, getPaymentIntent, getSetupIntent, stripeConfigured } from "@/lib/stripe";
import { parsePlanTrial, parseTrialBilling, trialEnd, trialLabel, trialNeedsCheckout, type PlanTrial, type TrialBilling } from "@/lib/plan-trial";
import type { Profile } from "@brandgills/shared";

// Membership plan trials (Admin → Membership Plans → Trial), server side:
//   startTrial()            free trial without a card: starts at once.
//                           with a card or a price: opens Stripe Checkout first.
//   fulfilTrialCheckout()   the member is back from Stripe (or the webhook ran):
//                           check the session, keep the card, start the trial.
//   runTrialConversions()   daily (cron): trials ending within a day that convert
//                           are charged the full plan on the saved card; the
//                           plan then continues from the end of the trial.
// Access always ends with the trial unless it converts (membership_expires_at).

type PlanRow = Record<string, unknown> & { id: string; name: string; audience: string; price_inr: number; duration_days: number; active: boolean };
const DAY = 86_400_000;
const money = (inr: number, country: string | null | undefined) => fmtCurrencyLocalized(inr, country);
const fmtDate = (d: Date) => d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
const base = (p: Pick<Profile, "account_type">) => `/${p.account_type === "creator" ? "creator" : "brand"}`;

/** The plan, its trial and when a trial started now would end — or why it can't start. */
async function trialFor(profile: Profile, planId: string, cardFingerprint?: string | null): Promise<{ plan: PlanRow; trial: PlanTrial; endsAt: Date } | { error: string }> {
  const { data, error } = await createAdminClient().from("membership_plans").select("*").eq("id", planId).maybeSingle();
  if (error) return { error: error.message };
  const plan = data as PlanRow | null;
  if (!plan || !plan.active) return { error: "This plan isn't available." };
  if (!planFits(plan, profile)) return { error: "This plan isn't available for your account type." };
  const trial = parsePlanTrial(plan as { access?: unknown; trial_days?: number | null });
  if (!trial.enabled) return { error: "This plan has no trial." };
  const endsAt = trialEnd(trial, Date.now());
  if (!endsAt) return { error: "This trial has ended. Choose the plan to keep going." };
  const price = await membershipPrice(plan, profile.country, null);
  if (price.hidden) return { error: "This plan isn't available in your country." };
  const eligible = await planTrialEligibility(profile, cardFingerprint);
  if (!eligible.ok) return { error: eligible.why };
  return { plan, trial, endsAt };
}

/** Puts the member on the plan until the trial ends and records the trial (once per account). */
async function activateTrial(profile: Profile, plan: PlanRow, endsAt: Date, paidInr: number, billing: TrialBilling | null): Promise<{ error: string } | { success: string }> {
  const admin = createAdminClient();
  const { error: profileError } = await admin.from("profiles").update({ membership_plan: plan.name, membership_expires_at: endsAt.toISOString() }).eq("id", profile.id);
  if (profileError) return { error: profileError.message };
  const row: Record<string, unknown> = {
    profile_id: profile.id,
    plan_id: plan.id,
    plan_name: plan.name,
    price_inr: paidInr,
    starts_at: new Date().toISOString(),
    expires_at: endsAt.toISOString(),
    source: "self",
    is_trial: true,
    ...(billing ? { trial_billing: billing } : {}),
  };
  const { error: subError } = await admin.from("membership_subscriptions").insert(row);
  if (subError) {
    // Without the record the trial could be started again, so take it back.
    await admin.from("profiles").update({ membership_plan: profile.membership_plan, membership_expires_at: profile.membership_expires_at }).eq("id", profile.id);
    if (/trial_billing/.test(subError.message)) return { error: "Trials with a card need migration 0100_plan_trial_billing.sql." };
    return { error: /is_trial/.test(subError.message) ? "Trials aren't switched on yet." : subError.message };
  }
  return { success: `Your trial of ${plan.name} has started. It ends on ${fmtDate(endsAt)}.` };
}

/** The charge for an amount in INR, in the member's own currency when Stripe takes it (else AED). */
function chargeOf(profile: Pick<Profile, "country">, inr: number, local: number | null) {
  const cur = chargeCurrencyFor(profile.country);
  const major = local != null && cur.code === currencyForCountry(profile.country).code ? local : inr * cur.perInr;
  return { code: cur.code, minor: Math.round(major * 100) };
}

export type StartTrialResult = { error: string } | { success: string } | { url: string };

/** Start a plan's trial: at once when it is free and needs no card, otherwise through Stripe Checkout. */
export async function startTrial(profile: Profile, planId: string, urls: { success: string; cancel: string }): Promise<StartTrialResult> {
  const t = await trialFor(profile, planId);
  if ("error" in t) return t;
  const { plan, trial, endsAt } = t;
  if (!trialNeedsCheckout(trial)) return activateTrial(profile, plan, endsAt, 0, null);

  if (!stripeConfigured()) return { error: "Online payments aren't set up yet, so this trial can't start." };
  const paid = trial.type === "paid";
  if (paid && trial.priceInr < MIN_CHARGE_INR) return { error: "This trial's price is below the minimum card payment. Please contact support." };
  const charge = paid ? chargeOf(profile, trial.priceInr, null) : { code: chargeCurrencyFor(profile.country).code, minor: 0 };
  const admin = createAdminClient();
  try {
    const customer = await createCustomer({ profileId: profile.id, name: profile.business_name || profile.full_name });
    const label = trialLabel(trial, (n) => money(n, profile.country), Date.now());
    const session = await createTrialCheckout({
      mode: paid ? "payment" : "setup",
      customer: customer.id,
      amountMinor: charge.minor,
      currency: charge.code,
      name: `BrandGills — ${plan.name} · ${label}`,
      successUrl: urls.success,
      cancelUrl: urls.cancel,
      clientReferenceId: profile.id,
      metadata: { profile_id: profile.id, purpose: "plan_trial", reference: plan.id, currency: charge.code },
      idempotencyKey: `bg_${profile.id}_trial_${plan.id}_${Date.now()}`,
    });
    if (!session.url) return { error: "Couldn't open the payment page. Please try again." };
    const { error } = await admin.from("razorpay_payments").insert({
      profile_id: profile.id,
      purpose: "plan_trial",
      reference: plan.id,
      amount_inr: paid ? trial.priceInr : 0,
      amount_paise: charge.minor,
      order_id: session.id,
    });
    if (error) return { error: /purpose/.test(error.message) ? "Trials with a card need migration 0100_plan_trial_billing.sql." : error.message };
    return { url: session.url };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Couldn't start the trial." };
  }
}

/**
 * A trial Checkout came back (success page or webhook). `row` is its payments
 * row, still "created". Checks the session, keeps the card, starts the trial — once.
 */
export async function fulfilTrialCheckout(row: Record<string, unknown>, profile: Profile, sessionId: string): Promise<{ error: string } | { success: string }> {
  const admin = createAdminClient();
  let billing: TrialBilling | null = null;
  let paymentRef = sessionId;
  try {
    const s = await getCheckoutSession(sessionId);
    if (s.metadata?.profile_id !== row.profile_id || s.metadata?.purpose !== "plan_trial") return { error: "The payment doesn't match the order. Nothing was added." };
    if (s.status !== "complete") return { error: "The card step hasn't been completed. Nothing was added." };
    let pm: string | null = null;
    if (s.mode === "setup") {
      if (!s.setup_intent) return { error: "The card wasn't saved. Please try again." };
      const si = await getSetupIntent(s.setup_intent);
      if (si.status !== "succeeded") return { error: "The card wasn't saved. Please try again." };
      pm = si.payment_method;
    } else {
      if (s.payment_status !== "paid" || s.amount_total !== Number(row.amount_paise)) return { error: "The payment doesn't match the order. Nothing was added." };
      if (!s.payment_intent) return { error: "The payment wasn't found." };
      const pi = await getPaymentIntent(s.payment_intent);
      pm = pi.payment_method;
      paymentRef = s.payment_intent;
    }
    if (!pm || !s.customer) return { error: "The card wasn't saved. Please try again." };
    // The card's fingerprint: one trial per card, whichever account it is used on.
    const fingerprint = await getCardFingerprint(pm).catch(() => null);
    billing = { customer: s.customer, paymentMethod: pm, autoConvert: false, ...(fingerprint ? { fingerprint } : {}) };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Couldn't confirm the card with Stripe." };
  }

  // Flip created → paid once: only one caller starts the trial.
  const { data: won } = await admin
    .from("razorpay_payments")
    .update({ status: "paid", payment_id: paymentRef, paid_at: new Date().toISOString() })
    .eq("id", String(row.id))
    .eq("status", "created")
    .select("id");
  if (!won?.length) return { success: "Your trial is already running." };

  const t = await trialFor(profile, String(row.reference), billing.fingerprint);
  if ("error" in t) {
    await admin.from("razorpay_payments").update({ status: "failed" }).eq("id", String(row.id));
    return { error: `${t.error}${Number(row.amount_inr) > 0 ? " Contact support for a refund of the trial price." : ""}` };
  }
  billing.autoConvert = t.trial.autoConvert;
  const res = await activateTrial(profile, t.plan, t.endsAt, Number(row.amount_inr) || 0, billing);
  if ("error" in res) return res;
  if (billing.autoConvert) {
    const price = await membershipPrice(t.plan, profile.country, null);
    await notifyProfile(profile.id, {
      category: "payment",
      title: `Your ${t.plan.name} trial has started`,
      sub: `It ends on ${fmtDate(t.endsAt)}. Then ${money(price.priceInr, profile.country)} is charged to your card unless you turn auto-billing off.`,
      link: `${base(profile)}/membership`,
      eyebrow: "Trial",
      emailSubject: `Your ${t.plan.name} trial has started`,
      emailBody: `Your trial runs until ${fmtDate(t.endsAt)}. When it ends we charge ${money(price.priceInr, profile.country)} to the card you saved so your plan continues without a break. You can turn auto-billing off any time before then from Membership.`,
      ctaLabel: "Open Membership",
    }).catch(() => undefined);
  }
  return res;
}

/** The member's running trial subscription (latest), if any. */
async function currentTrial(profileId: string) {
  const { data } = await createAdminClient()
    .from("membership_subscriptions")
    .select("*")
    .eq("profile_id", profileId)
    .eq("is_trial", true)
    .gt("expires_at", new Date().toISOString())
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  return data as (Record<string, unknown> & { id: string; plan_id: string; plan_name: string; expires_at: string }) | null;
}

/** For the Membership page: the running trial and its auto-billing, if any. */
export async function trialBillingStatus(profileId: string): Promise<{ plan: string; endsAt: string; autoConvert: boolean; card: boolean } | null> {
  const sub = await currentTrial(profileId).catch(() => null);
  if (!sub) return null;
  const b = parseTrialBilling(sub.trial_billing);
  return { plan: sub.plan_name, endsAt: sub.expires_at, autoConvert: !!b?.autoConvert && !b.convertedAt, card: !!b };
}

/** The member turns auto-billing off (or back on) for their running trial. */
export async function setTrialAutoBilling(profileId: string, on: boolean): Promise<{ error: string } | { success: string }> {
  const sub = await currentTrial(profileId);
  const b = sub ? parseTrialBilling(sub.trial_billing) : null;
  if (!sub || !b) return { error: "You're not on a trial with a saved card." };
  if (b.convertedAt) return { error: "Your plan has already started." };
  const next: TrialBilling = { ...b, autoConvert: on, cancelledAt: on ? undefined : new Date().toISOString() };
  const { error } = await createAdminClient().from("membership_subscriptions").update({ trial_billing: next }).eq("id", sub.id);
  if (error) return { error: error.message };
  return { success: on ? "Auto-billing is on: your plan continues when the trial ends." : "Auto-billing is off. Your access ends when the trial ends." };
}

/** Daily (cron): charge trials that convert and end within a day; tell members 2 days ahead. */
export async function runTrialConversions(): Promise<{ charged: number; failed: number; reminded: number }> {
  const out = { charged: 0, failed: 0, reminded: 0 };
  if (!stripeConfigured()) return out;
  const admin = createAdminClient();
  const now = Date.now();
  const { data, error } = await admin
    .from("membership_subscriptions")
    .select("*")
    .eq("is_trial", true)
    .not("trial_billing", "is", null)
    .gt("expires_at", new Date(now - DAY).toISOString())
    .lte("expires_at", new Date(now + 3 * DAY).toISOString())
    .limit(500);
  if (error || !data) return out;

  for (const sub of data as (Record<string, unknown> & { id: string; profile_id: string; plan_id: string; plan_name: string; expires_at: string })[]) {
    const b = parseTrialBilling(sub.trial_billing);
    if (!b || !b.autoConvert || b.convertedAt || b.failedAt) continue;
    const ends = new Date(sub.expires_at).getTime();
    const { data: profileRow } = await admin.from("profiles").select("*").eq("id", sub.profile_id).maybeSingle();
    if (!profileRow) continue;
    const profile = profileRow as Profile;
    const { data: planRow } = await admin.from("membership_plans").select("*").eq("id", sub.plan_id).maybeSingle();
    const plan = planRow as PlanRow | null;
    if (!plan) continue;
    const price = await membershipPrice(plan, profile.country, null);

    // Two days ahead: a heads-up that the card will be charged (once).
    if (ends - now > DAY) {
      const { error: dup } = await admin.from("email_reminders").insert({ profile_id: profile.id, reminder_key: `trial-charge-soon:${sub.id}` });
      if (!dup) {
        out.reminded++;
        await notifyProfile(profile.id, {
          category: "payment",
          title: `Your ${plan.name} trial ends on ${fmtDate(new Date(ends))}`,
          sub: `Then ${money(price.priceInr, profile.country)} is charged to your card. Turn auto-billing off in Membership if you don't want to continue.`,
          link: `${base(profile)}/membership`,
          eyebrow: "Trial",
          emailSubject: `Your ${plan.name} trial ends soon`,
          emailBody: `Your trial ends on ${fmtDate(new Date(ends))}. We'll then charge ${money(price.priceInr, profile.country)} to your saved card so your plan continues. Don't want to continue? Turn auto-billing off from Membership before then.`,
          ctaLabel: "Open Membership",
        }).catch(() => undefined);
      }
      continue;
    }

    // Within a day of the end: charge the full plan; it continues from the end of the trial.
    if (!plan.active || price.hidden || price.priceInr < MIN_CHARGE_INR) {
      await admin.from("membership_subscriptions").update({ trial_billing: { ...b, failedAt: new Date().toISOString(), error: "The plan isn't available any more." } }).eq("id", sub.id);
      continue;
    }
    const charge = chargeOf(profile, price.priceInr, price.local);
    try {
      const pi = await chargeSavedCard({
        customer: b.customer,
        paymentMethod: b.paymentMethod,
        amountMinor: charge.minor,
        currency: charge.code,
        description: `BrandGills — ${plan.name} membership (after trial)`,
        metadata: { profile_id: profile.id, purpose: "membership", reference: plan.id, trial_subscription: sub.id },
        idempotencyKey: `bg_trial_convert_${sub.id}`,
      });
      if (pi.status !== "succeeded") throw new Error(pi.status === "requires_action" ? "Your bank needs you to confirm this payment." : `Payment ${pi.status}.`);
      await admin.from("razorpay_payments").insert({ profile_id: profile.id, purpose: "membership", reference: plan.id, amount_inr: price.priceInr, amount_paise: charge.minor, order_id: pi.id, payment_id: pi.id, status: "paid", paid_at: new Date().toISOString() });
      await admin.from("membership_subscriptions").update({ trial_billing: { ...b, convertedAt: new Date().toISOString() } }).eq("id", sub.id);
      const res = await activateMembership(profile, plan.id, price.priceInr, pi.id);
      out.charged++;
      await notifyProfile(profile.id, {
        category: "payment",
        title: `${plan.name} continues`,
        sub: "error" in res ? `Payment received (${pi.id}), but the plan didn't start: ${res.error} Contact support.` : `${money(price.priceInr, profile.country)} was charged to your card. Thanks for staying with us.`,
        link: `${base(profile)}/membership`,
        eyebrow: "Membership",
        emailSubject: `Your ${plan.name} membership continues`,
        emailBody: `Your trial has ended and ${money(price.priceInr, profile.country)} was charged to your saved card. Your ${plan.name} plan continues without a break.`,
        details: [
          { label: "Plan", value: plan.name },
          { label: "Charged", value: money(price.priceInr, profile.country) },
          { label: "Payment", value: pi.id },
        ],
        ctaLabel: "Open Membership",
      }).catch(() => undefined);
    } catch (e) {
      const message = e instanceof Error ? e.message : "The payment failed.";
      await admin.from("membership_subscriptions").update({ trial_billing: { ...b, failedAt: new Date().toISOString(), error: message.slice(0, 300) } }).eq("id", sub.id);
      out.failed++;
      await notifyProfile(profile.id, {
        category: "payment",
        title: "We couldn't charge your card",
        sub: `Your ${plan.name} trial is ending. Buy the plan from Membership to keep your access.`,
        link: `${base(profile)}/membership`,
        eyebrow: "Membership",
        emailSubject: "Your card couldn't be charged",
        emailBody: `Your ${plan.name} trial is ending and we couldn't charge your saved card (${message}). Buy the plan from Membership to keep your access without a break.`,
        ctaLabel: "Open Membership",
      }).catch(() => undefined);
    }
  }
  return out;
}
