import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { getPlatformSettings } from "@/lib/platform-settings";
import { newReferralCode } from "@/lib/sales-agents";
import { normalizeReferralCode, referralCodeVariants } from "@/lib/referral";
import { notifyProfile } from "@/lib/notify";
import type { PlatformSettings } from "@brandgills/shared";

// Creator Refer & Earn: each creator's code and link, clicks, the friends who
// joined with it, and the reward (Admin → Platform Settings → Refer & Earn).

export type ReferSettings = PlatformSettings["creator_refer"];
export const REF_COOKIE = "bg_cref";
export const refLinkPath = (code: string) => `/r/${code}`;

const todayIso = () => new Date().toISOString().slice(0, 10);
/** The offer is running today (switched on and inside its dates). */
export function referRunning(r: ReferSettings): boolean {
  const t = todayIso();
  return r.enabled && (!r.starts_on || r.starts_on <= t) && (!r.ends_on || r.ends_on >= t);
}
/** This creator may see the tab: who it's for and which countries. */
export function referForCreator(r: ReferSettings, creator: { country: string | null; verified: boolean }): boolean {
  if (!r.enabled) return false;
  if (r.audience === "verified" && !creator.verified) return false;
  if (r.countries.length && !(creator.country && r.countries.includes(creator.country))) return false;
  return true;
}
export function rewardText(type: ReferSettings["reward_type"], value: number): string {
  if (type === "cash") return `AED ${value}`;
  if (type === "days") return `${value} free membership day${value === 1 ? "" : "s"}`;
  return `${value} credits`;
}

/** The creator's code, made from their username (or first name) the first time it's needed. */
export async function ensureReferCode(profile: { id: string; referral_code?: string | null; username?: string | null; full_name?: string | null }): Promise<string | null> {
  if (profile.referral_code) return profile.referral_code;
  const admin = createAdminClient();
  for (let i = 0; i < 6; i++) {
    const code = newReferralCode(profile.username || profile.full_name, i);
    const { error } = await admin.from("profiles").update({ referral_code: code }).eq("id", profile.id).is("referral_code", null);
    if (!error) {
      const { data } = await admin.from("profiles").select("referral_code").eq("id", profile.id).maybeSingle();
      return data?.referral_code ?? code;
    }
    if (error.code !== "23505") return null;
  }
  return null;
}

/** The creator who owns this code, or null. */
export async function findCreatorByCode(code: string): Promise<{ id: string; name: string } | null> {
  const clean = normalizeReferralCode(code);
  if (clean.length < 4) return null;
  const { data } = await createAdminClient().from("profiles").select("id, full_name, username, status").in("referral_code", referralCodeVariants(clean)).eq("account_type", "creator").limit(1).maybeSingle();
  if (!data || data.status === "suspended") return null;
  return { id: data.id, name: data.full_name || data.username || "A creator" };
}

/**
 * A new account was just confirmed: if it's a creator who came through another
 * creator's link (code saved in the sign-up details), record the referral and
 * give the reward when it's due at sign-up. Never throws.
 */
export async function recordCreatorReferral(newProfileId: string): Promise<void> {
  try {
    const admin = createAdminClient();
    const [{ data: u }, { data: p }] = await Promise.all([admin.auth.admin.getUserById(newProfileId), admin.from("profiles").select("account_type").eq("id", newProfileId).maybeSingle()]);
    const code = String((u?.user?.user_metadata as { creator_ref?: string } | undefined)?.creator_ref ?? "");
    if (!code || p?.account_type !== "creator") return;
    const referrer = await findCreatorByCode(code);
    if (!referrer || referrer.id === newProfileId) return;
    const r = (await getPlatformSettings()).creator_refer;
    if (!referRunning(r)) return;
    const { data: row, error } = await admin
      .from("creator_referrals")
      .insert({ referrer_id: referrer.id, referred_id: newProfileId, status: "joined", reward_type: r.reward_type, reward_value: r.reward_value })
      .select("id, referrer_id, reward_type, reward_value")
      .single();
    if (error || !row) return;
    if (r.reward_when === "signup") await giveReward(row, r);
    else await notifyProfile(referrer.id, { category: "account", title: "A friend joined with your link", sub: `You get ${rewardText(r.reward_type, r.reward_value)} when they take their first paid plan.`, link: "/creator/refer-earn" });
  } catch {
    // Referral tracking must never block a sign-up.
  }
}

/** The friend paid for their first membership: give the reward if it was waiting for that. Never throws. */
export async function creatorReferralPaid(profileId: string): Promise<void> {
  try {
    const admin = createAdminClient();
    const r = (await getPlatformSettings()).creator_refer;
    if (r.reward_when !== "paid") return;
    const { data: row } = await admin.from("creator_referrals").select("id, referrer_id, reward_type, reward_value").eq("referred_id", profileId).eq("status", "joined").maybeSingle();
    if (row) await giveReward(row, r);
  } catch {
    // Never block a payment.
  }
}

async function giveReward(row: { id: string; referrer_id: string; reward_type: string | null; reward_value: number | string | null }, r: ReferSettings) {
  const admin = createAdminClient();
  const type = (row.reward_type ?? r.reward_type) as ReferSettings["reward_type"];
  const value = Number(row.reward_value ?? r.reward_value) || 0;
  const { count } = await admin.from("creator_referrals").select("id", { count: "exact", head: true }).eq("referrer_id", row.referrer_id).in("status", ["pending", "rewarded"]);
  if ((count ?? 0) >= r.max_referrals) {
    await admin.from("creator_referrals").update({ status: "capped" }).eq("id", row.id);
    return;
  }
  if (type === "credits" && value > 0) {
    const { error } = await admin.from("credit_transactions").insert({ profile_id: row.referrer_id, type: "referral_reward", description: "Refer & Earn: a friend joined", amount: Math.round(value), direction: "credit" });
    if (error) {
      await admin.from("creator_referrals").update({ status: "pending" }).eq("id", row.id);
      return;
    }
    await admin.from("creator_referrals").update({ status: "rewarded", rewarded_at: new Date().toISOString() }).eq("id", row.id);
    await notifyProfile(row.referrer_id, { category: "account", title: `You earned ${rewardText(type, value)}`, sub: "A friend joined BrandGills with your link. The credits are in your wallet.", link: "/creator/refer-earn" });
    return;
  }
  await admin.from("creator_referrals").update({ status: "pending" }).eq("id", row.id);
  await notifyProfile(row.referrer_id, { category: "account", title: `You earned ${rewardText(type, value)}`, sub: "A friend joined BrandGills with your link. BrandGills will add your reward shortly.", link: "/creator/refer-earn" });
}

export interface MyReferStats {
  clicks: number;
  joined: number;
  rewarded: number;
  waiting: number;
}
export async function myReferStats(profileId: string): Promise<MyReferStats> {
  const admin = createAdminClient();
  const [{ count: clicks }, { data: rows }] = await Promise.all([
    admin.from("creator_referral_clicks").select("id", { count: "exact", head: true }).eq("referrer_id", profileId),
    admin.from("creator_referrals").select("status").eq("referrer_id", profileId),
  ]);
  const list = rows ?? [];
  return { clicks: clicks ?? 0, joined: list.length, rewarded: list.filter((x) => x.status === "rewarded").length, waiting: list.filter((x) => x.status === "joined" || x.status === "pending").length };
}

export interface ReferResults {
  migrated: boolean;
  creatorsWithLink: number;
  clicks30: number;
  joined30: number;
  rewarded: number;
  weekly: number[];
  top: { id: string; name: string; code: string | null; clicks: number; joined: number }[];
  latest: { kind: "join" | "click" | "reward"; text: string; at: string }[];
  pending: { id: string; referrer: string; friend: string; reward: string; at: string }[];
}
/** Admin → Refer & Earn → Results. */
export async function referResults(): Promise<ReferResults> {
  const admin = createAdminClient();
  const since = new Date(Date.now() - 30 * 86400000).toISOString();
  const since8w = new Date(Date.now() - 56 * 86400000).toISOString();
  const empty: ReferResults = { migrated: false, creatorsWithLink: 0, clicks30: 0, joined30: 0, rewarded: 0, weekly: Array(8).fill(0), top: [], latest: [], pending: [] };
  const probe = await admin.from("creator_referrals").select("id", { count: "exact", head: true });
  if (probe.error) return empty;
  const [{ count: withLink }, { count: clicks30 }, { data: refs }, { data: clicks }] = await Promise.all([
    admin.from("profiles").select("id", { count: "exact", head: true }).eq("account_type", "creator").not("referral_code", "is", null),
    admin.from("creator_referral_clicks").select("id", { count: "exact", head: true }).gte("created_at", since),
    admin.from("creator_referrals").select("id, referrer_id, referred_id, status, reward_type, reward_value, created_at, rewarded_at").order("created_at", { ascending: false }).limit(2000),
    admin.from("creator_referral_clicks").select("referrer_id, created_at").gte("created_at", since8w).order("created_at", { ascending: false }).limit(5000),
  ]);
  const R = refs ?? [], C = clicks ?? [];
  const ids = Array.from(new Set([...R.flatMap((r) => [r.referrer_id, r.referred_id]), ...C.slice(0, 50).map((c) => c.referrer_id)]));
  const { data: people } = ids.length ? await admin.from("profiles").select("id, full_name, username, referral_code").in("id", ids.slice(0, 1000)) : { data: [] };
  const who = new Map((people ?? []).map((p) => [p.id, p]));
  const nameOf = (id: string) => who.get(id)?.full_name || who.get(id)?.username || "A creator";
  const weekly = Array(8).fill(0) as number[];
  R.forEach((r) => {
    const w = Math.floor((Date.now() - new Date(r.created_at).getTime()) / (7 * 86400000));
    if (w < 8) weekly[7 - w]++;
  });
  const tally = new Map<string, { clicks: number; joined: number }>();
  C.forEach((c) => tally.set(c.referrer_id, { clicks: (tally.get(c.referrer_id)?.clicks ?? 0) + 1, joined: tally.get(c.referrer_id)?.joined ?? 0 }));
  R.forEach((r) => tally.set(r.referrer_id, { clicks: tally.get(r.referrer_id)?.clicks ?? 0, joined: (tally.get(r.referrer_id)?.joined ?? 0) + 1 }));
  const top = [...tally.entries()]
    .sort((a, b) => b[1].joined - a[1].joined || b[1].clicks - a[1].clicks)
    .slice(0, 5)
    .map(([id, t]) => ({ id, name: nameOf(id), code: who.get(id)?.referral_code ?? null, ...t }));
  const latest = [
    ...R.slice(0, 8).map((r) => ({ kind: (r.status === "rewarded" ? "reward" : "join") as "join" | "reward", text: `${nameOf(r.referred_id)} joined with ${nameOf(r.referrer_id)}'s link`, at: r.created_at })),
    ...C.slice(0, 8).map((c) => ({ kind: "click" as const, text: `Someone opened ${nameOf(c.referrer_id)}'s link`, at: c.created_at })),
  ]
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, 8);
  const pending = R.filter((r) => r.status === "pending").map((r) => ({ id: r.id, referrer: nameOf(r.referrer_id), friend: nameOf(r.referred_id), reward: rewardText((r.reward_type ?? "credits") as ReferSettings["reward_type"], Number(r.reward_value) || 0), at: r.created_at }));
  return {
    migrated: true,
    creatorsWithLink: withLink ?? 0,
    clicks30: clicks30 ?? 0,
    joined30: R.filter((r) => r.created_at >= since).length,
    rewarded: R.filter((r) => r.status === "rewarded").length,
    weekly,
    top,
    latest,
    pending,
  };
}
