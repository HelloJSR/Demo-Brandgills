import { cache } from "react";
import { parsePlanTrial } from "@/lib/plan-trial";
import { createAdminClient } from "@/lib/supabase/admin";
import { getPlatformSettings } from "@/lib/platform-settings";
import { ACCESS_RULE_KEYS, FEATURE_KEYS, PLAN_LIMITS, FEATURE_MODES, featureItem, type AccessRuleConfig, type AccessRuleKey, type FeatureConfig, type FeatureMode, type PlatformSettings } from "@brandgills/shared";

// Per-membership-plan overrides of the feature access matrix (migration 0059).
// A plan can open, price or switch off any screen / action for its members;
// anything it doesn't list follows the platform-wide Access Control.

export type PlanAccess = Record<string, FeatureConfig>;

/**
 * Lock points a plan can change. "Contact details in chat" is left out: it is
 * decided per collaboration for both sides at once, so it stays platform-wide.
 * They are stored as "rule.<name>" with mode free (unlocked) or credits (price).
 */
export const PLAN_RULE_KEYS: AccessRuleKey[] = ACCESS_RULE_KEYS.filter((k) => k !== "chat_contact");
const RULE_KEYS = new Set(PLAN_RULE_KEYS.map((k) => `rule.${k}`));

/** A lock point as this member's plan sees it (the platform-wide rule when the plan doesn't change it). */
export function applyPlanRule(base: AccessRuleConfig, key: AccessRuleKey, plan: PlanAccess): AccessRuleConfig {
  const o = plan[`rule.${key}`];
  if (!o) return base;
  return { ...base, locked: o.mode === "credits" && o.credits > 0, credits: o.mode === "credits" ? o.credits : 0 };
}

/** Keep only known features with a valid mode and a whole, sane credit price. */
export function parsePlanAccess(raw: unknown): PlanAccess {
  const out: PlanAccess = {};
  if (!raw || typeof raw !== "object") return out;
  for (const [key, v] of Object.entries(raw as Record<string, unknown>)) {
    const isRule = RULE_KEYS.has(key);
    if ((!FEATURE_KEYS.includes(key) && !isRule) || !v || typeof v !== "object") continue;
    const { mode, credits } = v as { mode?: unknown; credits?: unknown };
    if (!FEATURE_MODES.includes(mode as FeatureMode)) continue;
    // A lock point is either open (free) or costs credits — it can't be switched off.
    if (isRule && mode === "off") continue;
    const n = Math.round(Number(credits));
    out[key] = { mode: mode as FeatureMode, credits: Number.isFinite(n) ? Math.min(10000, Math.max(0, n)) : 0 };
  }
  return out;
}

/**
 * "Only for the first N days" (Admin → Trial Version): function → days from the
 * start of the membership. Stored in membership_plans.access under "days".
 */
export function parsePlanDays(raw: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  const days = raw && typeof raw === "object" ? (raw as Record<string, unknown>).days : null;
  if (!days || typeof days !== "object") return out;
  for (const [key, v] of Object.entries(days as Record<string, unknown>)) {
    const n = Math.round(Number(v));
    if ((FEATURE_KEYS.includes(key) || RULE_KEYS.has(key)) && Number.isFinite(n) && n >= 1 && n <= 365) out[key] = n;
  }
  return out;
}

/** The overrides of the plan this user is on right now ({} with no active plan). One lookup per request. */
export const activePlanAccess = cache(async (profileId: string): Promise<PlanAccess> => {
  const admin = createAdminClient();
  const { data: profile } = await admin.from("profiles").select("membership_plan, membership_expires_at").eq("id", profileId).maybeSingle();
  if (!profile?.membership_plan || !profile.membership_expires_at || new Date(profile.membership_expires_at).getTime() <= Date.now()) return {};
  const { data: plan } = await admin.from("membership_plans").select("access, duration_days").eq("name", profile.membership_plan).limit(1).maybeSingle();
  const access = parsePlanAccess(plan?.access);
  const days = parsePlanDays(plan?.access);
  // The current subscription ("*": is_trial only exists once migration 0095 has been run).
  const { data: sub } = await admin.from("membership_subscriptions").select("*").eq("profile_id", profileId).lte("starts_at", new Date().toISOString()).gt("expires_at", new Date().toISOString()).order("starts_at", { ascending: false }).limit(1).maybeSingle();
  // During the plan's trial, the screens and actions the admin switched off for trials stay off.
  if (sub?.is_trial && sub.plan_name === profile.membership_plan) {
    for (const key of parsePlanTrial(plan).off) access[key] = { mode: "off", credits: 0 };
  }
  if (!Object.keys(days).length) return access;
  // Functions that only last the first few days close once those days are over.
  const start = sub ? new Date(sub.starts_at).getTime() : new Date(profile.membership_expires_at).getTime() - (plan?.duration_days ?? 30) * 86_400_000;
  const dayNow = (Date.now() - start) / 86_400_000;
  for (const [key, n] of Object.entries(days)) {
    if (dayNow < n) continue;
    // A lock point goes back to its normal price; a screen or action is switched off.
    if (RULE_KEYS.has(key)) delete access[key];
    else access[key] = { mode: "off", credits: 0 };
  }
  return access;
});

/**
 * What applies to this user on top of the platform-wide Access Control: for an
 * agency, the Agency Portal prices from Admin → Access Control; then their
 * membership plan's overrides, which win over both.
 */
export const effectiveAccess = cache(async (profileId: string): Promise<PlanAccess> => {
  const [plan, { data: profile }, settings] = await Promise.all([
    activePlanAccess(profileId),
    createAdminClient().from("profiles").select("account_type").eq("id", profileId).maybeSingle(),
    getPlatformSettings(),
  ]);
  return profile?.account_type === "agency" ? { ...settings.agency_features, ...plan } : plan;
});

const modeText =(f: FeatureConfig) => (f.mode === "off" ? "Off" : f.mode === "free" || f.credits === 0 ? "Free" : `${f.credits} credits`);

/** Plain-language perks of a plan's overrides, for the plan card users see on their Wallet page. */
export function planHighlights(access: PlanAccess, settings: PlatformSettings, limits: Record<string, number> = {}): string[] {
  const caps = Object.entries(limits).map(([k, n]) => `Up to ${n.toLocaleString("en-IN")} ${PLAN_LIMITS[k]?.noun ?? "uses"} per period`);
  const free: string[] = [];
  const cheaper: string[] = [];
  const off: string[] = [];
  for (const [key, cfg] of Object.entries(access)) {
    const title = featureItem(key)?.title;
    if (!title) continue;
    const base = settings.features[key] ?? { mode: "free" as const, credits: 0 };
    if (modeText(cfg) === modeText(base)) continue;
    if (cfg.mode === "off") off.push(title);
    else if (modeText(cfg) === "Free") free.push(title);
    else if (cfg.mode === "credits" && base.mode === "credits" && cfg.credits < base.credits) cheaper.push(`${title}: ${cfg.credits} credits instead of ${base.credits}`);
    else if (cfg.mode === "credits") cheaper.push(`${title}: ${cfg.credits} credits`);
  }
  return [
    ...caps,
    ...free.slice(0, 4).map((t) => `${t} — free for members`),
    ...cheaper.slice(0, 3),
    ...(off.length ? [`Not included: ${off.slice(0, 3).join(", ")}${off.length > 3 ? "…" : ""}`] : []),
  ];
}
