import { revalidatePath } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { recordSaleWithOverrides } from "@/lib/sales-commission";
import { recordRedemption, type RedeemedCoupon } from "@/lib/coupons";
import type { Profile } from "@brandgills/shared";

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
export async function activateMembership(profile: Profile, planId: string, paidInr?: number, paymentId?: string, coupon?: RedeemedCoupon): Promise<MembershipResult> {
  const admin = createAdminClient();

  const { data: plan } = await admin
    .from("membership_plans")
    .select("id, name, audience, price_inr, duration_days, credits_included, active")
    .eq("id", planId)
    .maybeSingle();
  if (!plan || !plan.active) return { error: "This plan isn't available." };
  const audienceOk = plan.audience === "all" || (plan.audience === "creator" ? profile.account_type === "creator" : profile.account_type === "brand" || profile.account_type === "agency");
  if (!audienceOk) return { error: "This plan isn't available for your account type." };

  const price = paidInr ?? Number(plan.price_inr);
  const discountedSale = price < Number(plan.price_inr);
  const now = Date.now();
  const currentExpiry = profile.membership_expires_at ? new Date(profile.membership_expires_at).getTime() : 0;
  const renewing = profile.membership_plan === plan.name && currentExpiry > now;
  const startsAt = new Date(renewing ? currentExpiry : now);
  const expiresAt = new Date(startsAt.getTime() + plan.duration_days * 86_400_000);

  const { error } = await admin.from("profiles").update({ membership_plan: plan.name, membership_expires_at: expiresAt.toISOString() }).eq("id", profile.id);
  if (error) return { error: error.message };

  await admin.from("membership_subscriptions").insert({
    profile_id: profile.id,
    plan_id: plan.id,
    plan_name: plan.name,
    price_inr: price,
    starts_at: startsAt.toISOString(),
    expires_at: expiresAt.toISOString(),
    source: "self",
  });

  if (plan.credits_included > 0) {
    await admin.from("credit_transactions").insert({
      profile_id: profile.id,
      type: "membership_credits",
      description: `${plan.name} membership — included credits`,
      amount: plan.credits_included,
      direction: "credit",
    });
  }

  if (coupon) await recordRedemption(profile.id, coupon, { id: plan.id, name: plan.name }, price, paymentId);

  // Sales referral attribution (proposal §4.22): a membership bought by a
  // user who signed up through a sales member's link is credited to them.
  // The referrer's sponsors up the chain earn their team overrides too.
  if (profile.referred_by && price > 0) {
    const { data: referrer } = await admin.from("profiles").select("account_type").eq("id", profile.referred_by).maybeSingle();
    if (referrer?.account_type === "sales") {
      await recordSaleWithOverrides({
        salesId: profile.referred_by,
        customerId: profile.id,
        source: "platform",
        itemType: profile.account_type === "creator" ? "creator_membership" : "brand_membership",
        itemLabel: `${plan.name} membership${renewing ? " (renewal)" : ""}${discountedSale ? (coupon ? ` · coupon ${coupon.code}` : " · referral discount") : ""}`,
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
