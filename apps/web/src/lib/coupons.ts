import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { businessTypeOf, type Profile } from "@brandgills/shared";
import { fmtCurrencyLocalized } from "@/lib/currency";

// Membership coupons (Admin → Membership Coupons). A coupon says how much it
// takes off and who may use it; a member enters the code when buying a
// membership. Everything is checked here on the server, never in the browser.

export type CouponAudience = "creator" | "brand" | "agency";
export const COUPON_AUDIENCES: CouponAudience[] = ["creator", "brand", "agency"];

export interface Coupon {
  id: string;
  code: string;
  description: string | null;
  discount_type: "percent" | "flat";
  discount_value: number;
  max_discount_inr: number | null;
  audiences: CouponAudience[];
  plan_ids: string[];
  max_redemptions: number | null;
  per_user_limit: number;
  starts_at: string | null;
  expires_at: string | null;
  active: boolean;
  redeemed_count: number;
  /** Listed as an offer in the membership checkout (migration 0085). */
  show_at_checkout?: boolean;
}

/** Upper-case letters and digits only, as codes are stored. */
export function normalizeCouponCode(raw: unknown): string {
  return String(raw ?? "")
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .slice(0, 24);
}

/** Which kind of account this is for coupons: an agency is a brand account of the agency type. */
export function couponAudienceOf(profile: Pick<Profile, "account_type" | "metadata">): CouponAudience | null {
  if (profile.account_type === "creator") return "creator";
  if (profile.account_type === "brand") return businessTypeOf(profile.metadata) === "agency" ? "agency" : "brand";
  return null;
}

/** What a coupon takes off a price (never more than the price itself), in INR to the paisa. */
export function discountFor(coupon: Pick<Coupon, "discount_type" | "discount_value" | "max_discount_inr">, priceInr: number): number {
  let off = coupon.discount_type === "percent" ? (priceInr * Number(coupon.discount_value)) / 100 : Number(coupon.discount_value);
  if (coupon.discount_type === "percent" && coupon.max_discount_inr) off = Math.min(off, Number(coupon.max_discount_inr));
  return Math.round(Math.max(0, Math.min(off, priceInr)) * 100) / 100;
}

export interface CouponOffer {
  coupon: Coupon;
  originalInr: number;
  discountInr: number;
  finalInr: number;
}
export type CouponCheck = ({ ok: true } & CouponOffer) | { ok: false; error: string };

export async function findCoupon(code: string): Promise<Coupon | null> {
  if (code.length < 3) return null;
  const { data } = await createAdminClient().from("membership_coupons").select("*").eq("code", code).maybeSingle();
  return data ? ({ ...data, audiences: data.audiences ?? [], plan_ids: data.plan_ids ?? [] } as Coupon) : null;
}

/** Can this person use this coupon on this plan right now? The same words are shown to them, so keep them plain. */
export async function checkCoupon(profile: Pick<Profile, "id" | "account_type" | "metadata">, rawCode: string, plan: { id: string; price_inr: number | string }): Promise<CouponCheck> {
  const code = normalizeCouponCode(rawCode);
  if (!code) return { ok: false, error: "Enter a coupon code." };
  const coupon = await findCoupon(code);
  // The same answer for "no such code" and "switched off", so codes can't be probed.
  if (!coupon || !coupon.active) return { ok: false, error: "This coupon code isn't valid." };
  const now = Date.now();
  if (coupon.starts_at && new Date(coupon.starts_at).getTime() > now) return { ok: false, error: "This coupon isn't active yet." };
  if (coupon.expires_at && new Date(coupon.expires_at).getTime() <= now) return { ok: false, error: "This coupon has expired." };

  const audience = couponAudienceOf(profile);
  if (!audience || !coupon.audiences.includes(audience)) {
    return { ok: false, error: `This coupon isn't available for ${audience === "creator" ? "creator" : audience === "agency" ? "agency" : "brand"} accounts.` };
  }
  if (coupon.plan_ids.length && !coupon.plan_ids.includes(plan.id)) return { ok: false, error: "This coupon doesn't apply to this plan." };

  const price = Number(plan.price_inr);
  if (!(price > 0)) return { ok: false, error: "This plan is free, so a coupon isn't needed." };

  const admin = createAdminClient();
  if (coupon.max_redemptions !== null && coupon.redeemed_count >= coupon.max_redemptions) return { ok: false, error: "This coupon has been fully used." };
  const { count } = await admin.from("membership_coupon_redemptions").select("id", { count: "exact", head: true }).eq("coupon_id", coupon.id).eq("profile_id", profile.id);
  if ((count ?? 0) >= coupon.per_user_limit) return { ok: false, error: coupon.per_user_limit === 1 ? "You have already used this coupon." : "You have used this coupon the maximum number of times." };

  const discountInr = discountFor(coupon, price);
  return { ok: true, coupon, originalInr: price, discountInr, finalInr: Math.round((price - discountInr) * 100) / 100 };
}

export interface RedeemedCoupon {
  id: string;
  code: string;
  originalInr: number;
  discountInr: number;
}

/** Counts one use, once the membership is active. */
export async function recordRedemption(profileId: string, coupon: RedeemedCoupon, plan: { id: string; name: string }, paidInr: number, paymentId?: string): Promise<void> {
  const admin = createAdminClient();
  const { error } = await admin.from("membership_coupon_redemptions").insert({
    coupon_id: coupon.id,
    profile_id: profileId,
    plan_id: plan.id,
    plan_name: plan.name,
    original_inr: coupon.originalInr,
    discount_inr: coupon.discountInr,
    paid_inr: paidInr,
    payment_id: paymentId ?? null,
  });
  if (error) return;
  const { count } = await admin.from("membership_coupon_redemptions").select("id", { count: "exact", head: true }).eq("coupon_id", coupon.id);
  await admin.from("membership_coupons").update({ redeemed_count: count ?? 0, updated_at: new Date().toISOString() }).eq("id", coupon.id);
}

/** One coupon listed in the membership "Review your order" popup. Money is already in the member's currency. */
export interface CheckoutOffer {
  code: string;
  title: string;
  /** "25%" or "₹150". */
  big: string;
  /** What it takes off this order, e.g. "₹250". */
  save: string;
  saveInr: number;
  /** Short facts, e.g. "Valid till 25 Nov 2026", "Once per account", "Max ₹300", "32 left". */
  facts: string[];
  /** "Ends in 1 day 22 hrs" when it ends within 3 days. */
  endsSoon: string | null;
  /** False: listed greyed out with the reason (e.g. another plan only). */
  usable: boolean;
  reason?: string;
  best?: boolean;
}

const day = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

function endsSoonText(iso: string | null): string | null {
  if (!iso) return null;
  const ms = new Date(iso).getTime() - Date.now();
  if (ms <= 0 || ms > 3 * 86_400_000) return null;
  const hrs = Math.floor(ms / 3_600_000);
  if (hrs < 1) return "Ends within an hour";
  if (hrs < 24) return `Ends in ${hrs} hr${hrs === 1 ? "" : "s"}`;
  const d = Math.floor(hrs / 24);
  return `Ends in ${d} day${d === 1 ? "" : "s"}${hrs % 24 ? ` ${hrs % 24} hrs` : ""}`;
}

/**
 * Coupons the admin chose to show at checkout that this member can see: their
 * account type, live dates, uses left (overall and for them). Coupons for other
 * plans are listed greyed out. Best saving first. Empty when the column isn't
 * there yet or the plan is free.
 */
export async function listCheckoutOffers(
  profile: Pick<Profile, "id" | "account_type" | "metadata" | "country">,
  plan: { id: string; name: string; priceInr: number },
): Promise<CheckoutOffer[]> {
  if (!(plan.priceInr > 0)) return [];
  const audience = couponAudienceOf(profile);
  if (!audience) return [];
  const admin = createAdminClient();
  const { data, error } = await admin.from("membership_coupons").select("*").eq("active", true).eq("show_at_checkout", true).limit(50);
  if (error || !data?.length) return [];
  const now = Date.now();
  const coupons = (data as Coupon[])
    .map((c) => ({ ...c, audiences: c.audiences ?? [], plan_ids: c.plan_ids ?? [] }))
    .filter(
      (c) =>
        c.audiences.includes(audience) &&
        (!c.starts_at || new Date(c.starts_at).getTime() <= now) &&
        (!c.expires_at || new Date(c.expires_at).getTime() > now) &&
        (c.max_redemptions === null || c.redeemed_count < c.max_redemptions),
    );
  if (!coupons.length) return [];

  const planIds = [...new Set(coupons.flatMap((c) => c.plan_ids))];
  const [{ data: mine }, { data: plans }] = await Promise.all([
    admin.from("membership_coupon_redemptions").select("coupon_id").eq("profile_id", profile.id).in("coupon_id", coupons.map((c) => c.id)),
    planIds.length ? admin.from("membership_plans").select("id, name").in("id", planIds) : Promise.resolve({ data: [] as { id: string; name: string }[] }),
  ]);
  const used = new Map<string, number>();
  for (const r of mine ?? []) used.set(r.coupon_id, (used.get(r.coupon_id) ?? 0) + 1);
  const planName = new Map((plans ?? []).map((p) => [p.id as string, p.name as string]));
  const money = (inr: number) => fmtCurrencyLocalized(inr, profile.country);

  const offers = coupons
    .filter((c) => (used.get(c.id) ?? 0) < c.per_user_limit)
    .map((c): CheckoutOffer => {
      const usable = !c.plan_ids.length || c.plan_ids.includes(plan.id);
      const saveInr = discountFor(c, plan.priceInr);
      const facts: string[] = [];
      facts.push(c.expires_at ? `Valid till ${day(c.expires_at)}` : "No expiry");
      facts.push(c.per_user_limit === 1 ? "Once per account" : `${c.per_user_limit} times per account`);
      if (c.discount_type === "percent" && c.max_discount_inr) facts.push(`Max ${money(Number(c.max_discount_inr))}`);
      if (c.max_redemptions !== null) {
        const left = c.max_redemptions - c.redeemed_count;
        if (left <= 50) facts.push(`${left} left`);
      }
      const names = c.plan_ids.map((id) => planName.get(id)).filter(Boolean) as string[];
      return {
        code: c.code,
        title:
          c.description?.trim() ||
          (c.discount_type === "percent" ? `${Number(c.discount_value)}% off your membership` : `${money(Number(c.discount_value))} off your membership`),
        big: c.discount_type === "percent" ? `${Number(c.discount_value)}%` : money(Number(c.discount_value)),
        save: money(saveInr),
        saveInr,
        facts,
        endsSoon: endsSoonText(c.expires_at),
        usable,
        reason: usable ? undefined : names.length ? `Only for ${names.join(", ")}` : `Not for the ${plan.name} plan`,
      };
    })
    .sort((a, b) => Number(b.usable) - Number(a.usable) || b.saveInr - a.saveInr);
  if (offers[0]?.usable && offers[0].saveInr > 0 && offers.filter((o) => o.usable).length > 1) offers[0].best = true;
  return offers;
}
