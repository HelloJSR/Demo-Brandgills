import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { Icon } from "@/components/icons/Icon";
import { MembershipPlans } from "@/components/wallet/MembershipPlans";
import { getPlatformSettings } from "@/lib/platform-settings";
import { parsePlanAccess, planHighlights } from "@/lib/plan-access";
import { razorpayConfigured, razorpayIsTest } from "@/lib/razorpay";
import type { MembershipPlan, Profile } from "@brandgills/shared";

/** Shown instead of the campaign form until the brand has picked one of the admin's membership plans. */
export async function MembershipRequired({ profile }: { profile: Profile }) {
  const supabase = await createClient();
  const [{ data: plans }, settings] = await Promise.all([
    supabase.from("membership_plans").select("*").eq("active", true).in("audience", ["brand", "all"]).order("sort_order"),
    getPlatformSettings(),
  ]);
  const list = (plans ?? []) as MembershipPlan[];

  return (
    <div className="mr-wrap">
      <div className="vg-banner vg-banner-info">
        <span className="vg-banner-icon">
          <Icon name="loyalty" size={22} />
        </span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div className="vg-banner-top">
            <b>Choose a membership plan to start creating campaigns</b>
          </div>
          <p>Your brand is verified. Pick the plan that suits you — your campaign form opens as soon as the plan is active.</p>
        </div>
      </div>
      {list.length > 0 ? (
        <MembershipPlans
          razorpay={{ enabled: razorpayConfigured(), test: razorpayIsTest() }}
          highlights={Object.fromEntries(list.map((p) => [p.id, planHighlights(parsePlanAccess(p.access), settings)]))}
          plans={list}
          country={profile.country}
          currentPlan={null}
          daysLeft={null}
        />
      ) : (
        <div className="card mt-16">
          <p className="text-sm">No membership plans are available yet. Please check back soon or contact support.</p>
          <Link href="/brand/support" className="btn btn-secondary btn-sm mt-8">
            Contact support
          </Link>
        </div>
      )}
    </div>
  );
}
