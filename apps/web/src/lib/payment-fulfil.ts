import "server-only";
import { after } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getCreditPackages, getPlatformSettings } from "@/lib/platform-settings";
import { membershipPrice } from "@/lib/country-pricing";
import { parsePlanRef } from "@/lib/plan-billing";
import { AI_MARKETING_LIVE } from "@/lib/ai-marketing";
import { chargeCurrencyFor, currencyForCountry, fmtCurrencyLocalized, inrToLocal } from "@/lib/currency";
import { activateMembership, upgradeCreditFor } from "@/lib/membership";
import { creatorReferralPaid } from "@/lib/creator-refer";
import { findCoupon, type RedeemedCoupon } from "@/lib/coupons";
import { getCheckoutSession, getPaymentCardLabel } from "@/lib/stripe";
import { fulfilTrialCheckout } from "@/lib/plan-trial-billing";
import { notifyProfile, type NotifyInput } from "@/lib/notify";
import { invoiceNo, taxSplit } from "@/lib/admin/invoices";
import { getBillingOverview, receiptNo } from "@/lib/billing";
import { resolveInvoiceFormat } from "@/lib/invoice-format";
import { buildInvoicePdf } from "@/lib/invoice-pdf";
import { countryName } from "@/lib/geo-regions";
import { senderFor } from "@/lib/email";
import type { PlatformSettings, Profile } from "@brandgills/shared";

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

export interface Receipt {
  /** Credit packs and memberships get a tax invoice; a wallet top-up gets a receipt. */
  kind: "invoice" | "receipt";
  /** The same number the document has in Billing on the site. */
  number: string;
  /** The Billing row ("m-…", "c-…", "w-…"), for the download link. */
  rowId: string;
  date: string;
  item: string;
  detail?: string;
  amountInr: number;
  paymentRef: string;
  /** "What next" box: what the payment unlocked. */
  next?: { title: string; text?: string; links?: { label: string; link: string }[] };
}

/** Amount with two decimals in the buyer's currency: ₹60.00, AED 2.64. */
function money2(inr: number, country: string | null): string {
  const cur = currencyForCountry(country);
  return `${cur.symbol}${inrToLocal(inr, country).toLocaleString(cur.locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/** The receipt e-mail's content (also used by the e-mail preview). */
export function receiptEmail(
  profile: Pick<Profile, "account_type" | "country">,
  r: Receipt,
  card: string | null,
  settings: PlatformSettings,
  buyer: { name: string; username?: string | null; email: string | null },
  breakdown?: { priceInr: number; discounts: { label: string; amountInr: number }[] },
): NotifyInput {
  const fmt = resolveInvoiceFormat(settings, profile.country);
  const portal = profile.account_type === "creator" ? "creator" : "brand";
  const doc = r.kind === "invoice" ? "invoice" : "receipt";
  const total = money2(r.amountInr, profile.country);
  const taxPct = fmt.effectiveTaxPct;
  const taxName = fmt.tax_name;
  const { net, tax } = taxSplit(r.amountInr, taxPct);
  const date = new Date(r.date).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
  const code = currencyForCountry(profile.country).code;
  let currencyName = code;
  try {
    currencyName = `${code} - ${new Intl.DisplayNames("en", { type: "currency" }).of(code) ?? code}`;
  } catch {}
  const withTax = r.kind === "invoice" && taxPct > 0;
  return {
    category: "payment",
    title: "Payment received",
    sub: `${total} for ${r.item}. Thank you!`,
    link: `/${portal}/billing`,
    eyebrow: r.kind === "invoice" ? fmt.title : "Payment receipt",
    emailSubject: `Your BrandGills ${doc} ${r.number}`,
    emailBody: `Your payment of **${total}** for **${r.item}** was successful. Your ${doc} is attached as a PDF.`,
    invoice: {
      heading: r.kind === "invoice" ? "Your Invoice" : "Your Receipt",
      number: r.number,
      badge: "PAID",
      fields: [
        { label: "Paid on", value: date },
        { label: "Payment method", value: card ?? "Card" },
        { label: "Billed to", value: buyer.name, sub: [buyer.username ? `@${buyer.username.replace(/^@/, "")}` : "", buyer.email ?? ""].filter(Boolean).join(" · ") || undefined },
        { label: "Currency", value: currencyName },
        { label: "Payment reference", value: r.paymentRef },
        { label: "Status", value: "Paid in full" },
      ],
      items: [
        {
          label: r.item,
          sub: [r.detail, "Qty: 1"].filter(Boolean).join(" · "),
          value: money2(withTax ? net : r.amountInr, profile.country),
        },
      ],
      totals: [
        ...(r.kind === "invoice" && breakdown && fmt.show_discount
          ? [
              { label: "Plan price", value: money2(breakdown.priceInr, profile.country) },
              ...breakdown.discounts.map((d) => ({ label: d.label, value: `− ${money2(d.amountInr, profile.country)}` })),
            ]
          : []),
        { label: "Subtotal", value: money2(withTax ? net : r.amountInr, profile.country) },
        ...(withTax ? [{ label: `${taxName} (${taxPct}%)`, value: money2(tax, profile.country) }] : []),
        { label: "Total", value: total, strong: true },
        { label: "Amount paid", value: total, strong: true },
      ],
    },
    ctaLabel: `Download ${doc} (PDF)`,
    ctaLink: `/${portal}/billing/${r.rowId}?download=1`,
    secondaryCta: { label: "View in Billing", link: `/${portal}/billing` },
    next: r.next,
    finePrint: `${r.kind === "invoice" && !fmt.tax_on && fmt.status_line ? `${fmt.status_line}. ` : ""}Payments are processed securely by Stripe. BrandGills never sees or stores your card details.`,
  };
}

/**
 * The receipt: in the app and by e-mail from invoice@, with the invoice (or
 * receipt) attached as a PDF. Sent after the response so the payer isn't kept
 * waiting on the mail server.
 */
function sendReceipt(profile: Profile, r: Receipt) {
  after(async () => {
    try {
      const admin = createAdminClient();
      const [settings, { data: auth }, card] = await Promise.all([getPlatformSettings(), admin.auth.admin.getUserById(profile.id), getPaymentCardLabel(r.paymentRef)]);
      const fmt = resolveInvoiceFormat(settings, profile.country);
      const row = (await getBillingOverview(profile.id)).rows.find((x) => x.id === r.rowId);
      const breakdown = r.kind === "invoice" && fmt.show_discount ? row?.breakdown : undefined;
      const buyer = { name: profile.business_name || profile.full_name || profile.username || "Customer", username: profile.username, email: auth.user?.email ?? null };
      const pdf = buildInvoicePdf({
        kind: r.kind,
        number: r.number,
        date: r.date,
        seller: {
          company: fmt.company,
          address: fmt.address || undefined,
          taxId: (fmt.tax_on && fmt.tax_no) || undefined,
          supportEmail: fmt.email || (senderFor("billing").match(/<([^>]+)>/)?.[1] ?? "invoice@brandgills.ai"),
        },
        buyer: { ...buyer, country: profile.country, countryLabel: profile.country ? countryName(profile.country) : null },
        item: r.item,
        detail: r.detail,
        amountInr: r.amountInr,
        taxPct: fmt.effectiveTaxPct,
        paymentRef: r.paymentRef,
        format: { title: fmt.title, showLogo: fmt.show_logo, taxName: fmt.tax_name, statusLine: fmt.status_line, footer: fmt.footer, extras: fmt.extras },
        breakdown,
      });
      await notifyProfile(profile.id, {
        ...receiptEmail(profile, r, card, settings, buyer, breakdown),
        attachments: [{ filename: `BrandGills-${r.number}.pdf`, content: pdf, contentType: "application/pdf" }],
      });
    } catch (e) {
      console.error("[receipt] failed:", e instanceof Error ? e.message : e);
    }
  });
}

export async function fulfilCheckout(sessionId: string, expectProfileId?: string): Promise<FulfilResult> {
  const admin = createAdminClient();
  const { data: row } = await admin.from("razorpay_payments").select("*").eq("order_id", sessionId).maybeSingle();
  if (!row) return { error: "This payment wasn't found." };
  if (expectProfileId && row.profile_id !== expectProfileId) return { error: "This payment doesn't belong to your account." };
  if (row.status === "paid") return { success: "Payment already received — thank you." };

  const { data: profileRow } = await admin.from("profiles").select("*").eq("id", row.profile_id).maybeSingle();
  if (!profileRow) return { error: "The account for this payment wasn't found." };
  const profile = profileRow as Profile;
  // A membership trial with a card (setup or a paid trial): its own checks (lib/plan-trial-billing.ts).
  if (row.purpose === "plan_trial") return fulfilTrialCheckout(row, profile, sessionId);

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
    const { data: tx, error } = await admin
      .from("wallet_transactions")
      .insert({
        profile_id: profile.id,
        type: "escrow_deposit",
        description: `Wallet top-up via Stripe (${paymentRef})`,
        amount: inr,
        direction: "credit",
      })
      .select("id, created_at")
      .single();
    if (error || !tx) return { error: `Payment received (${paymentRef}) but crediting failed: ${error?.message ?? "no ledger row"}. Contact support.` };
    sendReceipt(profile, {
      kind: "receipt",
      number: receiptNo(tx.id, tx.created_at),
      rowId: `w-${tx.id}`,
      date: tx.created_at,
      item: "Wallet top-up",
      detail: "Added to your BrandGills wallet",
      amountInr: inr,
      paymentRef,
      next: {
        title: `${fmtCurrencyLocalized(inr, profile.country)} is in your wallet`,
        text: "Use it to secure the budget for your next campaign or to pay creators.",
        links: [
          { label: "Post a campaign", link: `/${(profile.account_type === "creator" ? "creator" : "brand")}/campaigns/new` },
          { label: "Open wallet", link: `/${(profile.account_type === "creator" ? "creator" : "brand")}/wallet` },
        ],
      },
    });
    return { success: `${fmtCurrencyLocalized(inr, profile.country)} added to your wallet.` };
  }
  if (row.purpose === "credits") {
    const pkg = (await getCreditPackages()).find((p) => p.id === row.reference);
    const credits = pkg?.credits ?? 0;
    const { data: tx, error } = await admin
      .from("credit_transactions")
      .insert({
        profile_id: profile.id,
        type: "credit_purchase",
        description: `Purchased ${credits} credits via Stripe (${paymentRef})`,
        amount: credits,
        direction: "credit",
        price_inr: inr,
      })
      .select("id, created_at")
      .single();
    if (error || !tx) return { error: `Payment received (${paymentRef}) but crediting failed: ${error?.message ?? "no ledger row"}. Contact support.` };
    sendReceipt(profile, {
      kind: "invoice",
      number: invoiceNo("credits", tx.id, tx.created_at),
      rowId: `c-${tx.id}`,
      date: tx.created_at,
      item: pkg ? pkg.label : "Credit pack",
      detail: `${credits} credits`,
      amountInr: inr,
      paymentRef,
      next: {
        title: `${credits} credits added to your account`,
        text: profile.account_type === "creator" ? "Use them for AI content and to unlock campaign details." : "Use them to unlock creator profiles and for AI content.",
        links:
          profile.account_type === "creator"
            ? [
                { label: "Find campaigns", link: "/creator/campaigns" },
                ...(AI_MARKETING_LIVE ? [{ label: "AI Content Studio", link: "/creator/ai-studio" }] : [{ label: "Complete your profile", link: "/creator/profile/edit" }]),
              ]
            : [
                { label: "Find creators", link: "/brand/discovery" },
                ...(AI_MARKETING_LIVE ? [{ label: "AI Content Studio", link: "/brand/ai-studio" }] : [{ label: "Open wallet", link: "/brand/wallet" }]),
              ],
      },
    });
    return { success: `${credits} credits added to your account.` };
  }
  // Membership — the coupon the payment was started with is counted now that it is paid.
  let coupon: RedeemedCoupon | undefined;
  if (row.coupon_code) {
    const ref = parsePlanRef(String(row.reference));
    // "*": price_yearly_inr only exists once migration 0096 has been run.
    const [found, { data: plan }] = await Promise.all([findCoupon(String(row.coupon_code)), admin.from("membership_plans").select("*").eq("id", ref.planId).maybeSingle()]);
    if (found && plan) {
      const listPrice = (await membershipPrice(plan, profile.country, ref.period)).priceInr;
      // What the coupon took off is the list price less what was paid, not counting an upgrade's credit.
      const upgrade = await upgradeCreditFor(profile, String(plan.name), listPrice);
      coupon = { id: found.id, code: found.code, originalInr: listPrice, discountInr: Math.max(0, listPrice - (upgrade?.creditInr ?? 0) - inr) };
    }
  }
  const res = await activateMembership(profile, String(row.reference), inr, paymentRef, coupon);
  if ("error" in res) return { error: `Payment received (${paymentRef}) but activating the plan failed: ${res.error} Contact support.` };
  // Creator Refer & Earn: the friend’s first paid plan can trigger their referrer’s reward.
  if (profile.account_type === "creator") await creatorReferralPaid(profile.id);
  const { data: sub } = await admin
    .from("membership_subscriptions")
    .select("id, plan_name, created_at, expires_at")
    .eq("profile_id", profile.id)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (sub) {
    const until = new Date(sub.expires_at).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
    sendReceipt(profile, {
      kind: "invoice",
      number: invoiceNo("membership", sub.id, sub.created_at),
      rowId: `m-${sub.id}`,
      date: sub.created_at,
      item: `${sub.plan_name} membership`,
      detail: `Valid until ${until}`,
      amountInr: inr,
      paymentRef,
      next: {
        title: `Your ${sub.plan_name} plan is active until ${until}`,
        text: "Everything in your plan is ready to use now.",
        links:
          profile.account_type === "creator"
            ? [
                { label: "Find campaigns", link: "/creator/campaigns" },
                { label: "Complete your profile", link: "/creator/profile/edit" },
              ]
            : [
                { label: "Post a campaign", link: "/brand/campaigns/new" },
                { label: "Find creators", link: "/brand/discovery" },
              ],
      },
    });
  }
  return { success: res.success };
}
