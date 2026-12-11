import { randomUUID } from "crypto";
import { checkPlanLimit } from "@/lib/plan-limits";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getPlatformSettings } from "@/lib/platform-settings";
import { activePlanAccess, effectiveAccess } from "@/lib/plan-access";
import { FEATURE_EXTRAS, featureCost, featureItem, featureModules, type FeatureConfig, type FeaturePortal } from "@brandgills/shared";

// Server-side enforcement of the feature access matrix (Admin → Access
// Control; FEATURE_CATALOG in @brandgills/shared).
//  * page features in Credits mode are a one-time unlock per user, recorded
//    in access_unlocks as (rule_key = feature key, target_id = "page").
//  * action features in Credits mode charge on every use — each use is its
//    own access_unlocks row with a fresh target id, written by the same
//    atomic unlock_access() function (balance check + debit + record).

const PAGE_TARGET = "page";

// DEV ONLY (DEV_UNLOCK_FEATURES=brand.marketing,brand.marketing_send in .env.local):
// opens the listed features on a local server without changing the plans or
// Access Control settings in the database. Always ignored in production.
function devUnlocked(key: string): boolean {
  if (process.env.NODE_ENV === "production") return false;
  return (process.env.DEV_UNLOCK_FEATURES ?? "")
    .split(",")
    .map((k) => k.trim())
    .includes(key);
}

/**
 * The access setting that applies to a feature — for one user when `profileId`
 * is given: their active membership plan can open, price or switch off the
 * feature for its members; otherwise (and for anything the plan doesn't list)
 * the platform-wide setting from Admin → Access Control applies.
 */
export async function getFeatureConfig(key: string, profileId?: string): Promise<FeatureConfig> {
  if (devUnlocked(key)) return { mode: "free", credits: 0 };
  const settings = await getPlatformSettings();
  // Optional functions ("Add a function") are free until the admin adds them.
  if (FEATURE_EXTRAS.some((e) => e.key === key) && !settings.feature_extras.added.includes(key)) return { mode: "free", credits: 0 };
  if (profileId) {
    const override = (await effectiveAccess(profileId))[key];
    if (override) return override;
  }
  return settings.features[key] ?? { mode: "free", credits: 0 };
}

/** Page features this user has already paid to unlock. */
async function unlockedPages(profileId: string, keys: string[]): Promise<Set<string>> {
  if (keys.length === 0) return new Set();
  const supabase = await createClient();
  const { data } = await supabase.from("access_unlocks").select("rule_key").eq("profile_id", profileId).eq("target_id", PAGE_TARGET).in("rule_key", keys);
  return new Set((data ?? []).map((r) => r.rule_key as string));
}

/** "off" with plan = the member's plan doesn't include it (shown locked); without = switched off for everyone. */
export type PageAccess = { state: "open" } | { state: "off"; plan?: boolean } | { state: "locked"; credits: number };

/** Can this user open a page feature right now? */
export async function pageAccess(profileId: string, key: string): Promise<PageAccess> {
  const f = await getFeatureConfig(key, profileId);
  if (f.mode === "off") return { state: "off", plan: (await activePlanAccess(profileId))[key]?.mode === "off" };
  if (f.mode === "free" || featureCost(f) === 0) return { state: "open" };
  const unlocked = await unlockedPages(profileId, [key]);
  return unlocked.has(key) ? { state: "open" } : { state: "locked", credits: featureCost(f) };
}

/**
 * Sidebar state per route for one portal: "off" (switched off for everyone —
 * hidden), "locked" (costs credits, not yet unlocked) or "plan" (the member's
 * plan doesn't include it — shown with a lock instead of disappearing).
 */
export async function navFeatureLocks(profileId: string, portal: FeaturePortal): Promise<Record<string, "off" | "locked" | "plan">> {
  const settings = await getPlatformSettings();
  const pages = featureModules(portal, settings.feature_extras.added)
    .flatMap((m) => m.items)
    .filter((i) => i.kind === "page" && i.href);
  // This user's plan (if any) can change what each screen costs, or whether it is available.
  const plan = await activePlanAccess(profileId);
  const applied = await effectiveAccess(profileId);
  const cfg = (key: string) => applied[key] ?? settings.features[key];
  const paid = pages.filter((i) => cfg(i.key)?.mode === "credits" && featureCost(cfg(i.key)) > 0);
  const unlocked = await unlockedPages(
    profileId,
    paid.map((i) => i.key),
  );
  const out: Record<string, "off" | "locked" | "plan"> = {};
  for (const i of pages) {
    if (devUnlocked(i.key)) continue;
    const mode = cfg(i.key)?.mode;
    if (mode === "off") out[i.href!] = plan[i.key]?.mode === "off" ? "plan" : "off";
    else if (paid.includes(i) && !unlocked.has(i.key)) out[i.href!] = "locked";
  }
  return out;
}

async function charge(profileId: string, key: string, target: string, cost: number): Promise<{ ok: true } | { ok: false; error: string }> {
  const { error } = await createAdminClient().rpc("unlock_access", { p_profile: profileId, p_rule: key, p_target: target, p_cost: cost });
  if (error) {
    if (/insufficient_credits/.test(error.message)) return { ok: false, error: `You need ${cost} credits for this — top up from Wallet.` };
    return { ok: false, error: error.message };
  }
  return { ok: true };
}

/** One-time unlock of a page feature (Credits mode). */
export async function unlockPageFeature(profileId: string, key: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const item = featureItem(key);
  if (!item || item.kind !== "page") return { ok: false, error: "Unknown feature." };
  const f = await getFeatureConfig(key, profileId);
  if (f.mode === "off") return { ok: false, error: "This feature is turned off." };
  return charge(profileId, key, PAGE_TARGET, featureCost(f));
}

/**
 * Gate for an action feature, called from its server action before doing
 * the work: blocks it when Off, charges the configured credits when in
 * Credits mode (per use), and lets it through when Free.
 */
// `tag` ("email:<campaign id>") starts the charge record, so Campaigns → Billing can find what a campaign cost.
export async function gateActionFeature(profileId: string, key: string, tag?: string): Promise<{ ok: true; charged: number } | { ok: false; error: string }> {
  if (devUnlocked(key)) return { ok: true, charged: 0 };
  const f = await getFeatureConfig(key, profileId);
  if (f.mode === "off") return { ok: false, error: `${featureItem(key)?.title ?? "This feature"} isn't available on your current plan.` };
  // The plan's quantity cap ("up to 10 campaigns") is checked before anything is charged.
  const limit = await checkPlanLimit(profileId, key);
  if (!limit.ok) return limit;
  const cost = featureCost(f);
  if (cost === 0) return { ok: true, charged: 0 };
  const res = await charge(profileId, key, tag ? `${tag}:${randomUUID()}` : randomUUID(), cost);
  return res.ok ? { ok: true, charged: cost } : res;
}
