import { createClient } from "@/lib/supabase/server";
import { checkPlanLimit } from "@/lib/plan-limits";
import { createAdminClient } from "@/lib/supabase/admin";
import { getPlatformSettings } from "@/lib/platform-settings";
import { accessCost, ACCESS_RULE_KEYS, type AccessRuleConfig, type AccessRuleKey } from "@brandgills/shared";
import { activePlanAccess, applyPlanRule } from "@/lib/plan-access";

// Server-side helpers for the Access Control Center (admin-configured lock
// points — see ACCESS_RULES in @brandgills/shared). Masking happens here,
// on the server, before data reaches the browser: a locked value is never
// sent to the client at all.

/**
 * A lock point's setting — for one member when `profileId` is given, so their
 * membership plan can open it or change its price; the platform-wide setting
 * (Admin → Access Control) otherwise.
 */
export async function getAccessRule(key: AccessRuleKey, profileId?: string): Promise<AccessRuleConfig> {
  const base = (await getPlatformSettings()).access[key];
  return profileId ? applyPlanRule(base, key, await activePlanAccess(profileId)) : base;
}

/** Every lock point as this member sees it. */
export async function accessRulesFor(profileId: string): Promise<Record<AccessRuleKey, AccessRuleConfig>> {
  const [settings, plan] = await Promise.all([getPlatformSettings(), activePlanAccess(profileId)]);
  return Object.fromEntries(ACCESS_RULE_KEYS.map((k) => [k, applyPlanRule(settings.access[k], k, plan)])) as Record<AccessRuleKey, AccessRuleConfig>;
}

/** Which of `targetIds` this profile has unlocked for a rule. */
export async function getUnlockedTargets(profileId: string, rule: AccessRuleKey, targetIds: string[]): Promise<Set<string>> {
  if (targetIds.length === 0) return new Set();
  const supabase = await createClient();
  const { data } = await supabase.from("access_unlocks").select("target_id").eq("profile_id", profileId).eq("rule_key", rule).in("target_id", targetIds);
  return new Set((data ?? []).map((r) => r.target_id as string));
}

/** Campaign brand reveal uses a different rule for barter vs everything else. */
export function brandIdentityRuleFor(campaignType: string | null | undefined): AccessRuleKey {
  return campaignType === "barter" ? "brand_identity_barter" : "brand_identity_paid";
}

export type UnlockResult = { ok: true; charged: number; already: boolean } | { ok: false; error: string };

/**
 * Spends credits and records the unlock in one database transaction
 * (public.unlock_access, service role only). The cost always comes from the
 * admin's settings, never from the client.
 */
export async function performUnlock(profileId: string, rule: AccessRuleKey, targetId: string): Promise<UnlockResult> {
  // The plan's cap on creator profiles unlocked per period (opening one already unlocked stays free).
  if (rule === "creator_profile") {
    const { data: had } = await createAdminClient().from("creator_unlocks").select("creator_id").eq("brand_id", profileId).eq("creator_id", targetId).maybeSingle();
    if (!had) {
      const limit = await checkPlanLimit(profileId, "rule.creator_profile");
      if (!limit.ok) return { ok: false, error: limit.error };
    }
  }
  const config = await getAccessRule(rule, profileId);
  const cost = accessCost(config);
  const { data, error } = await createAdminClient().rpc("unlock_access", {
    p_profile: profileId,
    p_rule: rule,
    p_target: targetId,
    p_cost: cost,
  });
  if (error) {
    if (/insufficient_credits/.test(error.message)) return { ok: false, error: `You need ${cost} credits for this — top up from Wallet.` };
    return { ok: false, error: error.message };
  }
  const already = data === "already_unlocked";
  return { ok: true, charged: already ? 0 : cost, already };
}

export interface ChatContactState {
  /** Contact details are being hidden in this chat right now. */
  hidden: boolean;
  /** The parties may pay to open contact sharing. */
  canUnlock: boolean;
  credits: number;
}

/**
 * Contact-sharing state for one collaboration's chat. An unlock by either
 * party opens it for both, so this reads the other party's unlock too
 * (service role — access_unlocks RLS only shows a user their own rows).
 */
export async function getChatContactState(collaborationId: string): Promise<ChatContactState> {
  const rule = await getAccessRule("chat_contact");
  if (!rule.locked) return { hidden: false, canUnlock: false, credits: 0 };
  const { count } = await createAdminClient()
    .from("access_unlocks")
    .select("profile_id", { count: "exact", head: true })
    .eq("rule_key", "chat_contact")
    .eq("target_id", collaborationId);
  const unlocked = (count ?? 0) > 0;
  return { hidden: !unlocked, canUnlock: !unlocked && rule.allow_unlock !== false, credits: accessCost(rule) };
}

/**
 * What a locked name looks like everywhere (brand names for creators, creator
 * names for brands): the first letter and a fixed run of stars — e.g.
 * "N******". Always the same length so it never hints at how long the real
 * name is. Built on the server; the real name never reaches the browser.
 */
export function maskName(name: string | null | undefined): string {
  const first = (name ?? "").trim().charAt(0).toUpperCase();
  return `${first || "*"}******`;
}
