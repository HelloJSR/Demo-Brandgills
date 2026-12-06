import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { Icon } from "@/components/icons/Icon";
import { MembershipPlans } from "@/components/wallet/MembershipPlans";
import { getPlatformSettings } from "@/lib/platform-settings";
import { parsePlanAccess, planHighlights } from "@/lib/plan-access";
import { parsePlanLimits, type PlanUsageRow } from "@/lib/plan-limits";
import { hasActiveMembership } from "@/lib/brand-membership";
import { onPlanTrial, planTrialEligibility } from "@/lib/membership";
import { fmtDate } from "@/lib/format";
import { stripeConfigured, stripeIsTest } from "@/lib/stripe";
import { referralDiscountFor, referralDiscountText } from "@/lib/referral";
import type { MembershipPlan, Profile } from "@brandgills/shared";
import { planAudiencesFor } from "@/lib/plan-audience";
import { nowMs } from "@/lib/format";
import { plansForCountry } from "@/lib/country-pricing";
import { parsePlanTrial } from "@/lib/plan-trial";
import { trialBillingStatus } from "@/lib/plan-trial-billing";

/** The brand's membership: where it stands, how much of the plan is used, and the plans to choose from. */
export async function MembershipRequired({ profile, usage = [] }: { profile: Profile; usage?: PlanUsageRow[] }) {
  const supabase = await createClient();
  const [{ data: plans }, settings, referral] = await Promise.all([
    supabase.from("membership_plans").select("*").eq("active", true).in("audience", planAudiencesFor(profile)).order("sort_order"),
    getPlatformSettings(),
    referralDiscountFor(profile),
  ]);
  const list = await plansForCountry((plans ?? []) as MembershipPlan[], profile.country, profile.membership_plan);
  const isCreator = profile.account_type === "creator";
  const active = hasActiveMembership(profile);
  const daysLeft = active ? Math.max(0, Math.ceil((new Date(profile.membership_expires_at as string).getTime() - nowMs()) / 86_400_000)) : null;
  const current = active ? list.find((p) => p.name === profile.membership_plan) : undefined;
  // Free trials on plans (migration 0095): who may start one, and whether the current plan is one.
  const anyTrial = list.some((p) => parsePlanTrial(p as { access?: unknown; trial_days?: number | null }).enabled);
  const [trialCheck, trialNow] = await Promise.all([anyTrial ? planTrialEligibility(profile) : Promise.resolve({ ok: false as const, why: "" }), active ? onPlanTrial(profile) : Promise.resolve(false)]);
  // A running trial with a saved card: its auto-billing, which the member can switch off (migration 0100).
  const trialBilling = trialNow ? await trialBillingStatus(profile.id) : null;
  // A plan bought yearly runs longer than its own validity.
  const periodDays = daysLeft !== null && daysLeft > (current?.duration_days ?? 30) ? 365 : (current?.duration_days ?? 30);
  const elapsedPct = active && daysLeft !== null ? Math.min(100, Math.max(0, Math.round(((periodDays - daysLeft) / periodDays) * 100))) : 0;

  return (
    <div className="mr-wrap">
      <section className={`mr-hero${active ? " on" : ""}`}>
        <div className="mr-hero-main">
          <span className="mr-hero-icon">
            <Icon name={active ? "loyalty" : "lock"} size={24} />
          </span>
          <div className="mr-hero-text">
            <small>{active ? (trialNow ? "Your free trial" : "Your membership") : "No active plan"}</small>
            <h2>{active ? profile.membership_plan : "Choose a plan to unlock your panel"}</h2>
            <p>
              {active
                ? `${trialNow ? "Free until" : "Valid until"} ${fmtDate(profile.membership_expires_at as string)} · ${daysLeft} day${daysLeft === 1 ? "" : "s"} left${trialNow ? ". Buy the plan below to keep it after the trial." : ""}`
                : isCreator
                  ? "Finding collaborations, chats, agreements, deliverables, AI tools and more come with a plan. Your profile, social accounts, wallet, notifications, events and support are always open."
                  : "Campaigns, creator discovery, collaborations, AI tools and more come with a plan. Your profile, wallet, notifications, events and support are always open."}
            </p>
            {active && (
              <div className="mr-period" aria-hidden>
                <u style={{ width: `${elapsedPct}%` }} />
              </div>
            )}
          </div>
        </div>
        {usage.length > 0 && (
          <div className="mr-tiles">
            {usage.map((u) => {
              const pct = Math.min(100, Math.round((u.used / u.limit) * 100));
              return (
                <div className={`mr-tile${pct >= 100 ? " full" : ""}`} key={u.key}>
                  <small>{u.noun}</small>
                  <b>
                    {u.used.toLocaleString("en-IN")}
                    <span> / {u.limit.toLocaleString("en-IN")}</span>
                  </b>
                  <i>
                    <u style={{ width: `${pct}%` }} />
                  </i>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {referral && list.some((p) => Number(p.price_inr) > 0) && (
        <div className="mr-referral" role="note">
          <span className="mr-referral-ic">
            <Icon name="checkCircle" size={18} />
          </span>
          <div>
            <b>{referralDiscountText(referral, profile.country)} off your first membership</b>
            <small>
              You joined with {referral.agent}&apos;s referral code <span className="mr-referral-code">{referral.code}</span>. The discount is taken off at checkout.
            </small>
          </div>
        </div>
      )}

      {list.length > 0 ? (
        <MembershipPlans
          payments={{ enabled: stripeConfigured(), test: stripeIsTest() }}
          highlights={Object.fromEntries(list.map((p) => [p.id, planHighlights(parsePlanAccess(p.access), settings, parsePlanLimits(p.access))]))}
          plans={list}
          country={profile.country}
          currentPlan={active ? profile.membership_plan : null}
          daysLeft={daysLeft}
          expiresAt={active ? profile.membership_expires_at : null}
          trialOk={trialCheck.ok}
          onTrial={trialNow}
          trialBilling={trialBilling}
        />
      ) : (
        <div className="card mt-16">
          <p className="text-sm">No membership plans are available yet. Please check back soon or contact support.</p>
          <Link href={isCreator ? "/creator/support" : "/brand/support"} className="btn btn-secondary btn-sm mt-8">
            Contact support
          </Link>
        </div>
      )}
    </div>
  );
}
