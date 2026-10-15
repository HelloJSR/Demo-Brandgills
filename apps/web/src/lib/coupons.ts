import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { businessTypeOf, type Profile } from "@brandgills/shared";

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
