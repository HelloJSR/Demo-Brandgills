import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { planAudienceOf } from "@/lib/plan-audience";
import { notifyAdmins, notifyProfile, type NotifyInput } from "@/lib/notify";
import { parsePlanLimits } from "@/lib/plan-limits";
import type { Profile } from "@brandgills/shared";

// Free trials (Admin → Memberships → Trial Version). A trial is a free, hidden
// membership plan — one per portal — so everything plans already do works for
// it unchanged: its own feature access and limits (lib/plan-access.ts,
// lib/plan-limits.ts), included credits, the end date and the reminders. The
// plan is kept inactive so nobody can buy it; only startTrial() hands it out.
// Its trial settings live next to the access rules, under access.trial.

export type TrialPortal = "brand" | "agency" | "creator";
export const TRIAL_PORTALS: TrialPortal[] = ["brand", "agency", "creator"];
export const TRIAL_PORTAL_LABEL: Record<TrialPortal, string> = { brand: "Brand", agency: "Agency", creator: "Creator" };
export const TRIAL_PLAN_NAME: Record<TrialPortal, string> = { brand: "Free trial · Brand", agency: "Free trial · Agency", creator: "Free trial · Creator" };
export const isTrialPlanName = (name: string | null | undefined): boolean => !!name && Object.values(TRIAL_PLAN_NAME).includes(name);

/** What can end a trial early, per portal ("whichever comes first"). */
export const USAGE_END: Record<TrialPortal, { key: string; noun: string }[]> = {
  brand: [
    { key: "brand.campaign_create", noun: "campaigns posted" },
    { key: "rule.creator_profile", noun: "creator unlocks" },
  ],
  agency: [
    { key: "brand.campaign_create", noun: "campaigns posted" },
    { key: "rule.creator_profile", noun: "creator unlocks" },
  ],
  creator: [{ key: "rule.campaign_apply", noun: "campaign applications" }],
};

export type TrialStart = "signup" | "approval" | "admin";
export interface TrialAutomations {
  /** Rescue quiet trials: on day N, if the score is low, send tips + an offer. */
  rescue: { on: boolean; day: number; below: number };
  /** Hot lead: when the score passes N, tell the admins (and sales) to follow up. */
  hot: { on: boolean; above: number };
  /** Limit reached: someone used up a trial limit — send the upgrade e-mail. */
  limit: { on: boolean };
  /** Win back: N days after a trial ended without a purchase, send a comeback offer. */
  winback: { on: boolean; days: number; coupon: string };
}
export interface TrialConfig {
  on: boolean;
  /** When a trial is given: at sign-up, when the account is approved, or only by an admin. */
  start: TrialStart;
  /** standard: only what the access list opens; reverse: everything open for the trial. */
  model: "standard" | "reverse";
  /** One trial per person — checked by account, and (below) mobile number and e-mail tricks. */
  once: boolean;
  /** The playbook the settings started from (shown as a label only). */
  play: string | null;
  /** Reminder e-mails: 3 days before, on the last day, when it has ended. */
  remind: { d3: boolean; last: boolean; end: boolean };
  /** End early after this much usage (0 = no cap), by USAGE_END key. */
  endOn: Record<string, number>;
  /** Extra repeat-trial checks. */
  guard: { mobile: boolean; alias: boolean };
  automations: TrialAutomations;
  /** A/B test: variant B gets other length / credits; new trials are split 50/50. */
  experiment: { on: boolean; days: number; credits: number; since: string | null };
}
export const DEFAULT_TRIAL: TrialConfig = {
  on: false,
  start: "signup",
  model: "standard",
  once: true,
  play: null,
  remind: { d3: true, last: true, end: true },
  endOn: {},
  guard: { mobile: true, alias: true },
  automations: { rescue: { on: false, day: 10, below: 40 }, hot: { on: false, above: 70 }, limit: { on: false }, winback: { on: false, days: 7, coupon: "" } },
  experiment: { on: false, days: 7, credits: 20, since: null },
};

const bool = (v: unknown, d: boolean) => (typeof v === "boolean" ? v : d);
const int = (v: unknown, d: number, min: number, max: number) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : d;
};
const obj = (v: unknown) => (v && typeof v === "object" ? (v as Record<string, unknown>) : {});

export function parseTrialConfig(access: unknown): TrialConfig {
  const t = obj(obj(access).trial);
  const d = DEFAULT_TRIAL;
  const r = obj(t.remind), g = obj(t.guard), a = obj(t.automations), e = obj(t.experiment);
  const endOn: Record<string, number> = {};
  for (const [k, v] of Object.entries(obj(t.endOn))) {
    const n = int(v, 0, 0, 10000);
    if (n > 0) endOn[k] = n;
  }
  const rescue = obj(a.rescue), hot = obj(a.hot), limit = obj(a.limit), winback = obj(a.winback);
  return {
    on: t.on === true,
    start: t.start === "approval" || t.start === "admin" ? t.start : "signup",
    model: t.model === "reverse" ? "reverse" : "standard",
    once: bool(t.once, d.once),
    play: typeof t.play === "string" ? t.play.slice(0, 40) : null,
    remind: { d3: bool(r.d3, true), last: bool(r.last, true), end: bool(r.end, true) },
    endOn,
    guard: { mobile: bool(g.mobile, true), alias: bool(g.alias, true) },
    automations: {
      rescue: { on: bool(rescue.on, false), day: int(rescue.day, 10, 1, 90), below: int(rescue.below, 40, 1, 100) },
      hot: { on: bool(hot.on, false), above: int(hot.above, 70, 1, 100) },
      limit: { on: bool(limit.on, false) },
      winback: { on: bool(winback.on, false), days: int(winback.days, 7, 1, 90), coupon: typeof winback.coupon === "string" ? winback.coupon.trim().toUpperCase().slice(0, 32) : "" },
    },
    experiment: { on: bool(e.on, false), days: int(e.days, 7, 1, 90), credits: int(e.credits, 20, 0, 10000), since: typeof e.since === "string" ? e.since : null },
  };
}

export interface TrialPlan {
  id: string;
  name: string;
  portal: TrialPortal;
  duration_days: number;
  credits_included: number;
  access: Record<string, unknown>;
  config: TrialConfig;
}

/** The trial plan of each portal that has one. */
export async function getTrialPlans(): Promise<Partial<Record<TrialPortal, TrialPlan>>> {
  const { data } = await createAdminClient().from("membership_plans").select("id, name, duration_days, credits_included, access").in("name", Object.values(TRIAL_PLAN_NAME));
  const out: Partial<Record<TrialPortal, TrialPlan>> = {};
  for (const row of (data ?? []) as { id: string; name: string; duration_days: number; credits_included: number; access: Record<string, unknown> | null }[]) {
    const portal = TRIAL_PORTALS.find((p) => TRIAL_PLAN_NAME[p] === row.name);
    if (!portal) continue;
    const access = row.access ?? {};
    out[portal] = { id: row.id, name: row.name, portal, duration_days: row.duration_days, credits_included: row.credits_included, access, config: parseTrialConfig(access) };
  }
  return out;
}

/** gmail-style tricks fold to one address: name+1@gmail.com, n.a.m.e@gmail.com → name@gmail.com. */
export function emailKey(email: string): string {
  const [local = "", domain = ""] = email.trim().toLowerCase().split("@");
  const base = local.split("+")[0];
  const gmail = domain === "gmail.com" || domain === "googlemail.com";
  return `${gmail ? base.replace(/\./g, "") : base}@${gmail ? "gmail.com" : domain}`;
}

const fmt = (d: Date) => d.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
const portalBase = (portal: TrialPortal) => (portal === "creator" ? "/creator" : "/brand");

export type TrialResult = { ok: true; endsAt: string; variant: "A" | "B" } | { ok: false; error: string };

/**
 * Starts this account's free trial, if its portal has one switched on and it
 * applies now. "signup" and "approval" are the automatic moments (an account
 * waiting for approval gets it when approved); "admin" is a manual grant and
 * skips the start setting and the one-trial rule. Never throws.
 */
export async function startTrial(profileId: string, how: TrialStart): Promise<TrialResult> {
  try {
    const admin = createAdminClient();
    const { data: row } = await admin.from("profiles").select("id, account_type, metadata, status, mobile, membership_plan, membership_expires_at").eq("id", profileId).maybeSingle();
    if (!row) return { ok: false, error: "Account not found." };
    const profile = row as Pick<Profile, "id" | "account_type" | "metadata" | "status" | "mobile" | "membership_plan" | "membership_expires_at">;
    const portal = planAudienceOf(profile);
    if (!portal) return { ok: false, error: "Trials are for creator, brand and agency accounts." };

    const plans = await getTrialPlans();
    const plan = plans[portal];
    if (!plan || !plan.config.on) return { ok: false, error: `No ${TRIAL_PORTAL_LABEL[portal].toLowerCase()} trial is switched on.` };
    const cfg = plan.config;

    if (how !== "admin") {
      // At sign-up only when set to; an account still waiting for approval gets it on approval instead.
      if (how === "signup" && (cfg.start !== "signup" || profile.status === "pending_approval")) return { ok: false, error: "Not at sign-up." };
      if (how === "approval" && cfg.start === "admin") return { ok: false, error: "Only an admin gives this trial." };
    }

    if (profile.membership_expires_at && new Date(profile.membership_expires_at).getTime() > Date.now() && !isTrialPlanName(profile.membership_plan)) {
      return { ok: false, error: "This account already has an active membership." };
    }

    const { data: auth } = await admin.auth.admin.getUserById(profile.id);
    const key = auth.user?.email ? emailKey(auth.user.email) : null;
    const meta = (profile.metadata ?? {}) as Record<string, unknown>;

    if (cfg.once && how !== "admin") {
      const trialIds = Object.values(plans).map((p) => p!.id);
      const people = [profile.id];
      if (cfg.guard.mobile && profile.mobile) {
        const { data: same } = await admin.from("profiles").select("id").eq("mobile", profile.mobile).limit(20);
        for (const s of (same ?? []) as { id: string }[]) if (!people.includes(s.id)) people.push(s.id);
      }
      if (cfg.guard.alias && key) {
        const { data: same } = await admin.from("profiles").select("id").eq("metadata->>trial_email_key", key).limit(20);
        for (const s of (same ?? []) as { id: string }[]) if (!people.includes(s.id)) people.push(s.id);
      }
      const { count } = await admin.from("membership_subscriptions").select("id", { count: "exact", head: true }).in("profile_id", people).in("plan_id", trialIds);
      if ((count ?? 0) > 0) {
        await admin.from("profiles").update({ metadata: { ...meta, trial_blocked_at: new Date().toISOString() } }).eq("id", profile.id);
        return { ok: false, error: "This person has already had a free trial." };
      }
    }

    // A/B test: new trials are split 50/50; variant B has its own length and credits.
    const variant: "A" | "B" = cfg.experiment.on && Math.random() < 0.5 ? "B" : "A";
    const days = variant === "B" ? cfg.experiment.days : plan.duration_days;
    const credits = variant === "B" ? cfg.experiment.credits : plan.credits_included;

    const now = new Date();
    const endsAt = new Date(now.getTime() + days * 86_400_000);
    const { error } = await admin
      .from("profiles")
      .update({ membership_plan: plan.name, membership_expires_at: endsAt.toISOString(), metadata: { ...meta, trial_variant: variant, trial_started_at: now.toISOString(), ...(key ? { trial_email_key: key } : {}) } })
      .eq("id", profile.id);
    if (error) return { ok: false, error: error.message };
    await admin.from("membership_subscriptions").insert({ profile_id: profile.id, plan_id: plan.id, plan_name: plan.name, price_inr: 0, starts_at: now.toISOString(), expires_at: endsAt.toISOString(), source: "admin" });
    if (credits > 0) {
      await admin.from("credit_transactions").insert({ profile_id: profile.id, type: "membership_credits", description: "Free trial — included credits", amount: credits, direction: "credit" });
    }

    await notifyProfile(profile.id, {
      category: "account",
      title: "Your free trial has started",
      sub: `${days} days${credits ? ` and ${credits} free credits` : ""} — it ends on ${fmt(endsAt)}.`,
      link: `${portalBase(portal)}/dashboard`,
      eyebrow: "Free trial",
      emailSubject: `Your ${days}-day BrandGills trial has started`,
      emailBody: `Your free trial is active. ${cfg.model === "reverse" ? "Everything on BrandGills is open to you" : "You can use the features included in the trial"} until ${fmt(endsAt)}.${credits ? `\n\nWe've also added ${credits} free credits to your account.` : ""}`,
      details: [{ label: "Trial length", value: `${days} days` }, { label: "Ends on", value: fmt(endsAt) }, ...(credits ? [{ label: "Free credits", value: String(credits) }] : [])],
      ctaLabel: "Open BrandGills",
    });
    return { ok: true, endsAt: endsAt.toISOString(), variant };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Couldn't start the trial." };
  }
}

// ---------- activity score ("likely to buy") ----------

export interface TrialActivity {
  profileId: string;
  score: number;
  band: "hot" | "warm" | "cold";
  reason: string;
  usage: string;
  /** Some trial limit is used up. */
  atLimit: boolean;
  day: number;
}

async function countSince(key: string, profileId: string, since: string): Promise<number> {
  const db = createAdminClient();
  if (key === "brand.campaign_create") return (await db.from("campaigns").select("id", { count: "exact", head: true }).eq("brand_id", profileId).gte("created_at", since)).count ?? 0;
  if (key === "rule.creator_profile") return (await db.from("creator_unlocks").select("creator_id", { count: "exact", head: true }).eq("brand_id", profileId).gte("unlocked_at", since)).count ?? 0;
  if (key === "rule.campaign_apply") return (await db.from("campaign_applications").select("id", { count: "exact", head: true }).eq("creator_id", profileId).gte("applied_at", since)).count ?? 0;
  return 0;
}

/**
 * How likely someone on a trial is to buy, from what they actually did:
 * recent sign-ins, what they used, whether they hit a limit, and how far into
 * the trial they are. 0–100, with the main reason in plain words.
 */
export async function trialActivity(people: { id: string; metadata: Record<string, unknown> | null; avatar_url?: string | null; membership_expires_at: string }[], plan: TrialPlan): Promise<Map<string, TrialActivity>> {
  const out = new Map<string, TrialActivity>();
  const limits = parsePlanLimits(plan.access);
  const keys = USAGE_END[plan.portal].map((u) => u.key);
  const now = Date.now();
  await Promise.all(
    people.map(async (p) => {
      const meta = p.metadata ?? {};
      const started = typeof meta.trial_started_at === "string" ? meta.trial_started_at : new Date(new Date(p.membership_expires_at).getTime() - plan.duration_days * 86_400_000).toISOString();
      const day = Math.max(1, Math.ceil((now - new Date(started).getTime()) / 86_400_000));
      const counts = await Promise.all(keys.map((k) => countSince(k, p.id, started)));
      let score = 8;
      const why: string[] = [];
      const lastLogin = typeof meta.last_login_at === "string" ? now - new Date(meta.last_login_at).getTime() : Infinity;
      if (lastLogin < 2 * 86_400_000) {
        score += 22;
        why.push("signed in recently");
      } else if (lastLogin < 5 * 86_400_000) score += 10;
      else if (day > 3) why.push(`no sign-in for ${Math.round(lastLogin / 86_400_000) || day} days`);
      let atLimit = false;
      keys.forEach((k, i) => {
        const n = counts[i];
        if (!n) return;
        score += Math.min(30, n * (k === "rule.creator_profile" ? 8 : 14));
        if (limits[k] && n >= limits[k]) {
          atLimit = true;
          score += 15;
        }
      });
      if (atLimit) why.unshift("hit a trial limit");
      else if (counts.some((n) => n > 0)) why.unshift("using the main features");
      if (p.avatar_url) score += 6;
      if (counts.every((n) => n === 0) && day > 3) score -= 10;
      score = Math.max(1, Math.min(99, score));
      const usage = USAGE_END[plan.portal].map((u, i) => `${counts[i]}${limits[u.key] ? ` of ${limits[u.key]}` : ""} ${u.noun}`).join(" · ");
      out.set(p.id, { profileId: p.id, score, band: score >= 70 ? "hot" : score >= 40 ? "warm" : "cold", reason: why[0] ?? (counts.every((n) => n === 0) ? "hasn't used the main features yet" : "exploring"), usage, atLimit, day });
    }),
  );
  return out;
}

/** A short personal follow-up from what they did — the admin can edit it before sending. */
export function nudgeText(name: string, portal: TrialPortal, a: TrialActivity | undefined, daysLeft: number): string {
  const first = name.split(" ")[0] || "there";
  if (!a || a.band === "cold")
    return `Hi ${first},\n\nYour BrandGills trial has ${daysLeft} day${daysLeft === 1 ? "" : "s"} left. ${portal === "creator" ? "Complete your profile and apply to a campaign or two — brands are posting new briefs every day." : "Post your first campaign or unlock a few creators to see how it works for your brand."}\n\nReply to this e-mail if you'd like a hand getting started.`;
  if (a.atLimit)
    return `Hi ${first},\n\nYou've used up part of your trial already (${a.usage}) — great start. Pick a plan to keep going without a pause; everything you've set up stays as it is.\n\nYour trial ends in ${daysLeft} day${daysLeft === 1 ? "" : "s"}.`;
  return `Hi ${first},\n\nGood to see you using BrandGills (${a.usage}). Your trial ends in ${daysLeft} day${daysLeft === 1 ? "" : "s"} — choose a plan before then to keep everything running without a break.\n\nAny questions, just reply to this e-mail.`;
}

// ---------- the daily trial job (run by lib/reminders.ts) ----------

type Db = ReturnType<typeof createAdminClient>;
async function claim(db: Db, profileId: string, key: string): Promise<boolean> {
  const { error } = await db.from("email_reminders").insert({ profile_id: profileId, reminder_key: key });
  return !error;
}

/** Usage-based endings and the automations. Returns how many actions ran. */
export async function runTrialJobs(db: Db): Promise<number> {
  const plans = await getTrialPlans();
  let n = 0;
  const now = Date.now();
  for (const plan of Object.values(plans)) {
    if (!plan) continue;
    const cfg = plan.config;
    const base = portalBase(plan.portal);
    const { data } = await db.from("profiles").select("id, full_name, business_name, username, metadata, membership_expires_at").eq("membership_plan", plan.name).gt("membership_expires_at", new Date(now).toISOString()).limit(1000);
    const rows = (data ?? []) as { id: string; full_name: string | null; business_name: string | null; username: string | null; metadata: Record<string, unknown> | null; membership_expires_at: string }[];
    // Photos live on creator_profiles / brand_profiles, not on profiles.
    const ids = rows.map((r) => r.id);
    const [{ data: cps }, { data: bps }] = ids.length
      ? await Promise.all([db.from("creator_profiles").select("profile_id, avatar_url").in("profile_id", ids), db.from("brand_profiles").select("profile_id, logo_url").in("profile_id", ids)])
      : [{ data: [] }, { data: [] }];
    const photo = new Map<string, string>();
    for (const b of (bps ?? []) as { profile_id: string; logo_url: string | null }[]) if (b.logo_url) photo.set(b.profile_id, b.logo_url);
    for (const p of (cps ?? []) as { profile_id: string; avatar_url: string | null }[]) if (p.avatar_url) photo.set(p.profile_id, p.avatar_url);
    const people = rows.map((r) => ({ ...r, avatar_url: photo.get(r.id) ?? null }));
    const act = await trialActivity(people, plan);

    for (const p of people) {
      const a = act.get(p.id);
      const meta = p.metadata ?? {};
      const started = typeof meta.trial_started_at === "string" ? meta.trial_started_at : null;
      const name = p.business_name || p.full_name || p.username || "there";

      // End early on usage, whichever comes first.
      if (started && Object.keys(cfg.endOn).length) {
        let hit: string | null = null;
        for (const u of USAGE_END[plan.portal]) {
          const cap = cfg.endOn[u.key];
          if (cap && (await countSince(u.key, p.id, started)) >= cap) hit = `${cap} ${u.noun}`;
        }
        if (hit && (await claim(db, p.id, `trial-usage-end:${started.slice(0, 10)}`))) {
          await db.from("profiles").update({ membership_expires_at: new Date().toISOString() }).eq("id", p.id);
          await notifyProfile(p.id, { category: "payment", title: "Your free trial is complete", sub: `You reached ${hit} — pick a plan to keep going.`, link: `${base}/membership`, eyebrow: "Free trial", emailSubject: "Your BrandGills free trial is complete", emailBody: `You've reached ${hit}, which completes your free trial. Choose a plan to keep using everything without a break — all your work stays as it is.`, ctaLabel: "See plans" });
          n++;
          continue;
        }
      }
      if (!a) continue;
      const left = Math.max(0, Math.ceil((new Date(p.membership_expires_at).getTime() - now) / 86_400_000));
      const au = cfg.automations;
      if (au.rescue.on && a.day >= au.rescue.day && a.score < au.rescue.below && (await claim(db, p.id, `trial-rescue:${started?.slice(0, 10) ?? "x"}`))) {
        await notifyProfile(p.id, { category: "announcement", title: "A few ideas for your trial", sub: `${left} days left — here's how to get the most out of it.`, link: `${base}/dashboard`, eyebrow: "Free trial", emailSubject: "Getting the most out of your BrandGills trial", emailBody: nudgeText(name, plan.portal, a, left), ctaLabel: "Open BrandGills" });
        n++;
      }
      if (au.hot.on && a.score >= au.hot.above && (await claim(db, p.id, `trial-hot:${started?.slice(0, 10) ?? "x"}`))) {
        await notifyAdmins({ category: "account", title: "Hot trial lead", sub: `${name} (${TRIAL_PORTAL_LABEL[plan.portal]}) — score ${a.score}: ${a.reason}. ${left} days left.`, link: `/admin/trial?tab=people&portal=${plan.portal}`, emailSubject: `Hot trial lead: ${name}`, emailBody: `${name} looks likely to buy (score ${a.score} — ${a.reason}). Their trial ends in ${left} days. A quick call or message now usually helps.`, ctaLabel: "Open People on trial" });
        n++;
      }
      if (au.limit.on && a.atLimit && (await claim(db, p.id, `trial-limit:${started?.slice(0, 10) ?? "x"}`))) {
        await notifyProfile(p.id, { category: "payment", title: "You've reached a trial limit", sub: "Upgrade to keep going without a pause.", link: `${base}/membership`, eyebrow: "Free trial", emailSubject: "You've reached a limit of your BrandGills trial", emailBody: nudgeText(name, plan.portal, a, left), ctaLabel: "See plans" });
        n++;
      }
    }

    // Win back: trials that ended N days ago without a purchase.
    if (cfg.automations.winback.on) {
      const d = cfg.automations.winback.days;
      const { data: ended } = await db
        .from("membership_subscriptions")
        .select("profile_id, expires_at")
        .eq("plan_id", plan.id)
        .gte("expires_at", new Date(now - (d + 1) * 86_400_000).toISOString())
        .lt("expires_at", new Date(now - d * 86_400_000).toISOString())
        .limit(500);
      for (const s of (ended ?? []) as { profile_id: string; expires_at: string }[]) {
        const { count } = await db.from("membership_subscriptions").select("id", { count: "exact", head: true }).eq("profile_id", s.profile_id).gt("price_inr", 0).gte("starts_at", s.expires_at.slice(0, 10));
        if ((count ?? 0) > 0 || !(await claim(db, s.profile_id, `trial-winback:${s.expires_at.slice(0, 10)}`))) continue;
        const coupon = cfg.automations.winback.coupon;
        const msg: NotifyInput = { category: "announcement", title: "Come back to BrandGills", sub: coupon ? `Use code ${coupon} on any plan.` : "Your account is still here — pick a plan any time.", link: `${base}/membership`, emailSubject: coupon ? `A welcome-back offer: ${coupon}` : "Your BrandGills account is waiting", emailBody: `Your free trial ended ${d} days ago. Everything you set up is still here.${coupon ? `\n\nUse the code ${coupon} when you choose a plan.` : ""}`, ...(coupon ? { details: [{ label: "Code", value: coupon }] } : {}), ctaLabel: "See plans" };
        await notifyProfile(s.profile_id, msg);
        n++;
      }
    }
  }
  return n;
}
