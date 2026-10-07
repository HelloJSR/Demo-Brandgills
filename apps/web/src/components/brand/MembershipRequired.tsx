import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { Icon } from "@/components/icons/Icon";
import { MembershipPlans } from "@/components/wallet/MembershipPlans";
import { getPlatformSettings } from "@/lib/platform-settings";
import { parsePlanAccess, planHighlights } from "@/lib/plan-access";
import { parsePlanLimits, type PlanUsageRow } from "@/lib/plan-limits";
import { hasActiveMembership } from "@/lib/brand-membership";
import { razorpayConfigured, razorpayIsTest } from "@/lib/razorpay";
import type { MembershipPlan, Profile } from "@brandgills/shared";

/** The brand's membership: plan cards to choose from, and (once on a plan) how much of it is used. */
export async function MembershipRequired({ profile, usage = [] }: { profile: Profile; usage?: PlanUsageRow[] }) {
  const supabase = await createClient();
  const [{ data: plans }, settings] = await Promise.all([
    supabase.from("membership_plans").select("*").eq("active", true).in("audience", ["brand", "all"]).order("sort_order"),
    getPlatformSettings(),
  ]);
  const list = (plans ?? []) as MembershipPlan[];
  const active = hasActiveMembership(profile);
  const daysLeft = active ? Math.max(0, Math.ceil((new Date(profile.membership_expires_at as string).getTime() - Date.now()) / 86_400_000)) : null;

  return (
    <div className="mr-wrap">
      <div className={`vg-banner vg-banner-${active ? "ok" : "info"}`}>
        <span className="vg-banner-icon">
          <Icon name={active ? "checkCircle" : "loyalty"} size={22} />
        </span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div className="vg-banner-top">
            <b>{active ? `You're on the ${profile.membership_plan} plan` : "Choose a membership plan to unlock your brand panel"}</b>
            {active && <span className="vg-status vg-status-ok">{daysLeft} day{daysLeft === 1 ? "" : "s"} left</span>}
          </div>
          <p>
            {active
              ? "Everything in your plan is open. Renew or switch below whenever you like."
              : "Campaigns, creator discovery, collaborations, AI tools and more come with a plan. Pick one below and every section opens right away. Your profile, wallet, notifications, events and support are always open."}
          </p>
        </div>
      </div>

      {usage.length > 0 && (
        <div className="card mt-16">
          <div className="card-header">
            <h3>Your plan usage</h3>
          </div>
          <div className="mr-usage">
            {usage.map((u) => {
              const pct = Math.min(100, Math.round((u.used / u.limit) * 100));
              return (
                <div className="mr-usage-row" key={u.key}>
                  <span>{u.noun}</span>
                  <b>
                    {u.used.toLocaleString("en-IN")} / {u.limit.toLocaleString("en-IN")}
                  </b>
                  <i className={pct >= 100 ? "full" : ""}>
                    <u style={{ width: `${pct}%` }} />
                  </i>
                </div>
              );
            })}
          </div>
          <p className="text-xs text-muted mt-8">Counted from the day your current plan started.</p>
        </div>
      )}

      {list.length > 0 ? (
        <MembershipPlans
          razorpay={{ enabled: razorpayConfigured(), test: razorpayIsTest() }}
          highlights={Object.fromEntries(list.map((p) => [p.id, planHighlights(parsePlanAccess(p.access), settings, parsePlanLimits(p.access))]))}
          plans={list}
          country={profile.country}
          currentPlan={active ? profile.membership_plan : null}
          daysLeft={daysLeft}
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
