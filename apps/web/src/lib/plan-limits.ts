import { cache } from "react";
import { countBrandInvites } from "@/lib/campaign-invite-rules";
import { createAdminClient } from "@/lib/supabase/admin";
import { PLAN_LIMITS } from "@brandgills/shared";
import { parsePlanTrial } from "@/lib/plan-trial";

// Quantity caps of a membership plan ("up to 10 campaigns per membership
// period"). They live in membership_plans.access under "limits". Usage is
// counted from the real records created since the current subscription
// started, so there is no separate counter to drift.

export type PlanLimits = Record<string, number>;

export function parsePlanLimits(raw: unknown): PlanLimits {
  const out: PlanLimits = {};
  const limits = raw && typeof raw === "object" ? (raw as Record<string, unknown>).limits : null;
  if (!limits || typeof limits !== "object") return out;
  for (const [key, v] of Object.entries(limits as Record<string, unknown>)) {
    const n = Math.round(Number(v));
    if (key in PLAN_LIMITS && Number.isFinite(n) && n >= 1) out[key] = Math.min(1_000_000, n);
  }
  return out;
}

/** How a cap counts: over the whole membership (default), or per day / per week (Admin → Trial Version). */
export type LimitPeriod = "total" | "day" | "week";
export function parseLimitPeriods(raw: unknown): Record<string, LimitPeriod> {
  const out: Record<string, LimitPeriod> = {};
  const per = raw && typeof raw === "object" ? (raw as Record<string, unknown>).limit_per : null;
  if (!per || typeof per !== "object") return out;
  for (const [key, v] of Object.entries(per as Record<string, unknown>)) if (key in PLAN_LIMITS && (v === "day" || v === "week")) out[key] = v;
  return out;
}
const PERIOD_TEXT: Record<LimitPeriod, string> = { total: "per membership period", day: "per day", week: "per week" };

export interface ActivePlan {
  name: string;
  limits: PlanLimits;
  periods: Record<string, LimitPeriod>;
  /** Start of the current membership period. */
  since: Date;
  expiresAt: Date;
}

/** The plan this user is on right now (null with no active plan). One lookup per request. */
export const activePlan = cache(async (profileId: string): Promise<ActivePlan | null> => {
  const admin = createAdminClient();
  const { data: profile } = await admin.from("profiles").select("membership_plan, membership_expires_at").eq("id", profileId).maybeSingle();
  if (!profile?.membership_plan || !profile.membership_expires_at) return null;
  const expiresAt = new Date(profile.membership_expires_at);
  if (expiresAt.getTime() <= Date.now()) return null;
  const { data: plan } = await admin.from("membership_plans").select("access, duration_days").eq("name", profile.membership_plan).limit(1).maybeSingle();
  // "*": is_trial only exists once migration 0095 has been run.
  const { data: sub } = await admin
    .from("membership_subscriptions")
    .select("*")
    .eq("profile_id", profileId)
    .lte("starts_at", new Date().toISOString())
    .gt("expires_at", new Date().toISOString())
    .order("starts_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  const since = sub ? new Date(sub.starts_at) : new Date(expiresAt.getTime() - (plan?.duration_days ?? 30) * 86_400_000);
  // During the plan's trial its trial caps replace the plan's own (Admin → Membership Plans → Trial access).
  const trialLimits = sub?.is_trial && sub.plan_name === profile.membership_plan ? parsePlanTrial(plan).limits : {};
  return { name: profile.membership_plan, limits: { ...parsePlanLimits(plan?.access), ...trialLimits }, periods: parseLimitPeriods(plan?.access), since, expiresAt };
});

/** Where counting starts for a cap: the membership start, or the last day / week of it. */
function countFrom(plan: ActivePlan, key: string): Date {
  const per = plan.periods[key];
  if (!per) return plan.since;
  const back = new Date(Date.now() - (per === "day" ? 1 : 7) * 86_400_000);
  return back > plan.since ? back : plan.since;
}

async function countUsage(key: string, profileId: string, since: Date): Promise<number> {
  const admin = createAdminClient();
  const from = since.toISOString();
  if (key === "brand.campaign_create") {
    const { count } = await admin.from("campaigns").select("id", { count: "exact", head: true }).eq("brand_id", profileId).gte("created_at", from);
    return count ?? 0;
  }
  if (key === "rule.creator_profile") {
    const { count } = await admin.from("creator_unlocks").select("creator_id", { count: "exact", head: true }).eq("brand_id", profileId).gte("unlocked_at", from);
    return count ?? 0;
  }
  if (key === "brand.campaign_invite") {
    // Campaign collaborations the brand started itself: every one the creator didn't apply for.
    const { data: collabs } = await admin.from("collaborations").select("campaign_id, creator_id").eq("brand_id", profileId).not("campaign_id", "is", null).gte("created_at", from).limit(5000);
    const rows = (collabs ?? []) as { campaign_id: string; creator_id: string }[];
    if (!rows.length) return 0;
    const { data: applied } = await admin.from("campaign_applications").select("campaign_id, creator_id").in("campaign_id", Array.from(new Set(rows.map((r) => r.campaign_id))));
    return countBrandInvites(rows, (applied ?? []) as { campaign_id: string; creator_id: string }[]);
  }
  if (key === "rule.campaign_apply") {
    const { count } = await admin.from("campaign_applications").select("id", { count: "exact", head: true }).eq("creator_id", profileId).gte("applied_at", from);
    return count ?? 0;
  }
  if (key === "brand.marketing_whatsapp" || key === "brand.marketing_email") {
    // Messages / e-mails in campaigns that were queued or sent (recipients count, one each).
    const { data } = await admin
      .from("marketing_campaigns")
      .select("recipient_count")
      .eq("brand_id", profileId)
      .eq("channel", key === "brand.marketing_whatsapp" ? "whatsapp" : "email")
      .in("status", ["queued", "sent"])
      .gte("created_at", from)
      .limit(5000);
    const fromCampaigns = (data ?? []).reduce((n, r) => n + Number(r.recipient_count ?? 0), 0);
    if (key === "brand.marketing_whatsapp") return fromCampaigns;
    // The Email Marketing suite counts its own emails (campaigns and automations, queued or sent).
    const { count } = await admin
      .from("email_messages")
      .select("id", { count: "exact", head: true })
      .eq("brand_id", profileId)
      .eq("direction", "out")
      .in("kind", ["campaign", "automation"])
      .in("status", ["queued", "sent"])
      .gte("created_at", from);
    return fromCampaigns + (count ?? 0);
  }
  return 0;
}

/** Used so far and the plan cap (null = no cap) for one function. Without a plan, usage is counted for the current month. */
export async function limitUsage(profileId: string, key: string): Promise<{ used: number; limit: number | null }> {
  const plan = await activePlan(profileId);
  const now = new Date();
  const since = plan ? countFrom(plan, key) : new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  return { used: await countUsage(key, profileId, since), limit: plan?.limits[key] ?? null };
}

export type LimitCheck = { ok: true } | { ok: false; error: string };

/** Blocks a function once the member's plan cap for this period is used up. `adding` = how many it is about to use. */
export async function checkPlanLimit(profileId: string, key: string, adding = 1): Promise<LimitCheck> {
  if (!(key in PLAN_LIMITS)) return { ok: true };
  const plan = await activePlan(profileId);
  const limit = plan?.limits[key];
  if (!plan || !limit) return { ok: true };
  const used = await countUsage(key, profileId, countFrom(plan, key));
  if (used + adding <= limit) return { ok: true };
  const per = PERIOD_TEXT[plan.periods[key] ?? "total"];
  return {
    ok: false,
    error: `Your ${plan.name} plan includes up to ${limit.toLocaleString("en-IN")} ${PLAN_LIMITS[key].noun} ${per} and you've used ${used.toLocaleString("en-IN")}. ${plan.periods[key] ? "Try again later, or upgrade your plan to add more." : "Renew or upgrade your plan to add more."}`,
  };
}

export interface PlanUsageRow {
  key: string;
  noun: string;
  used: number;
  limit: number;
}

/** Used / allowed for every capped function of the member's plan. */
export async function planUsage(profileId: string): Promise<PlanUsageRow[]> {
  const plan = await activePlan(profileId);
  if (!plan) return [];
  const rows: PlanUsageRow[] = [];
  for (const [key, limit] of Object.entries(plan.limits)) {
    rows.push({ key, noun: PLAN_LIMITS[key].noun, used: await countUsage(key, profileId, countFrom(plan, key)), limit });
  }
  return rows;
}
