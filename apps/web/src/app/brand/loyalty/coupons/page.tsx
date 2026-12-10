import { getCurrentProfile } from "@/lib/auth/require-role";
import { currentWorkspaceRole } from "@/lib/workspace";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/ui/PageHeader";
import { CouponsBoard } from "@/components/loyalty/CouponsBoard";
import { getCouponStats, getCoupons, getGuestTagsByMobile, getMembers, getProgram, getStores, todayIn } from "@/lib/loyalty/data";
import { inTarget, COUPON_TARGETS, TAG_TARGET } from "@/lib/loyalty/types";
import { timeZoneForCountry } from "@/lib/timezone";
import { nowMs } from "@/lib/format";

// Loyalty & Coupons → Coupons.
export default async function LoyaltyCouponsPage() {
  const profile = await getCurrentProfile();
  const supabase = await createClient();
  const [coupons, stats, stores, members, program, role, { data: bp }, tagsByMobile] = await Promise.all([
    getCoupons(profile.id),
    getCouponStats(profile.id),
    getStores(profile.id),
    getMembers(profile.id),
    getProgram(profile.id),
    currentWorkspaceRole(),
    supabase.from("brand_profiles").select("*").eq("profile_id", profile.id).maybeSingle(),
    getGuestTagsByMobile(profile.id),
  ]);
  // Tags the brand put on its WiFi guests: a coupon can go to the members carrying one.
  const tags = Array.from(new Set([...tagsByMobile.values()].flat())).sort((a, b) => a.localeCompare(b));
  const targets = [...COUPON_TARGETS.map((t) => t.value), ...tags.map((t) => TAG_TARGET + t)];
  const now = nowMs();
  const targetCounts = Object.fromEntries(targets.map((t) => [t, members.filter((m) => inTarget(t, m, program, now, tagsByMobile)).length]));
  return (
    <div>
      <PageHeader title="Coupons" sub="Discounts and free items with their own codes, checked at the counter so each code works only as often as you allow." />
      <CouponsBoard
        coupons={coupons}
        stats={stats}
        stores={stores}
        targetCounts={targetCounts}
        tags={tags}
        today={todayIn(timeZoneForCountry(profile.country) ?? "Asia/Dubai")}
        brandName={profile.business_name || profile.full_name || "Your brand"}
        logoUrl={(bp?.logo_url as string | null) ?? null}
        canEdit={role !== "viewer"}
      />
    </div>
  );
}
