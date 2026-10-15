"use server";

import { createAdminClient } from "@/lib/supabase/admin";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { checkCoupon, normalizeCouponCode } from "@/lib/coupons";

// Members type a coupon code on the membership plans. This checks it against
// every plan they can buy, so each plan card can show its own discounted price.
// It only previews: nothing is used up until a membership is actually bought.

export type PlanOffer = { ok: true; discountInr: number; finalInr: number } | { ok: false; error: string };

export type CouponPreview =
  | { ok: true; code: string; description: string | null; discountLabel: string; plans: Record<string, PlanOffer> }
  | { ok: false; error: string };

export async function previewCoupon(rawCode: string): Promise<CouponPreview> {
  const code = normalizeCouponCode(rawCode);
  if (!code) return { ok: false, error: "Enter a coupon code." };
  const profile = await getCurrentProfile();

  const { data: plans } = await createAdminClient().from("membership_plans").select("id, price_inr, audience").eq("active", true);
  const mine = ((plans ?? []) as { id: string; price_inr: number; audience: string }[]).filter((p) => p.audience === "all" || (p.audience === "creator" ? profile.account_type === "creator" : profile.account_type === "brand" || profile.account_type === "agency"));

  const result: Record<string, PlanOffer> = {};
  let first: Extract<Awaited<ReturnType<typeof checkCoupon>>, { ok: true }> | null = null;
  let lastError = "This coupon code isn't valid.";
  for (const plan of mine) {
    const check = await checkCoupon(profile, code, plan);
    if (check.ok) {
      first ??= check;
      result[plan.id] = { ok: true, discountInr: check.discountInr, finalInr: check.finalInr };
    } else {
      lastError = check.error;
      result[plan.id] = { ok: false, error: check.error };
    }
  }
  // Valid for none of the plans: say why, instead of showing an "applied" coupon that does nothing.
  if (!first) return { ok: false, error: lastError };
  const c = first.coupon;
  return {
    ok: true,
    code: c.code,
    description: c.description,
    discountLabel: c.discount_type === "percent" ? `${Number(c.discount_value)}% off` : "Discount",
    plans: result,
  };
}
