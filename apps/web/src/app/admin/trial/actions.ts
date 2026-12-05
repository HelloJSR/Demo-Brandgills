"use server";

import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth/require-role";
import { logAdminAction } from "@/lib/admin/audit";
import type { AdminActionState } from "@/components/admin/ActionForm";
import { createAdminClient } from "@/lib/supabase/admin";
import { notifyProfile } from "@/lib/notify";
import { FEATURE_CATALOG, FEATURE_EXTRAS, PLAN_LIMITS, type FeaturePortal } from "@brandgills/shared";
import { DEFAULT_TRIAL, getTrialPlans, startTrial, TRIAL_PLAN_NAME, TRIAL_PORTALS, TRIAL_PORTAL_LABEL, USAGE_END, type TrialAutomations, type TrialConfig, type TrialPlan, type TrialPortal } from "@/lib/trial";

// Admin → Memberships → Trial Version.

function refresh() {
  revalidatePath("/admin/trial");
  revalidatePath("/admin/memberships");
  revalidatePath("/creator", "layout");
  revalidatePath("/brand", "layout");
}

/** Every screen / action of a portal opened for free — the reverse trial. */
function everythingFree(portal: TrialPortal): Record<string, { mode: "free"; credits: 0 }> {
  const catalog: FeaturePortal = portal === "creator" ? "creator" : "brand";
  const out: Record<string, { mode: "free"; credits: 0 }> = {};
  for (const m of FEATURE_CATALOG[catalog]) for (const i of m.items) if (i.kind === "page" || i.kind === "action" || i.kind === "rule") out[i.key] = { mode: "free", credits: 0 };
  return out;
}

/** Writes the trial plan (creating it the first time) with these settings. */
async function writePlan(portal: TrialPortal, existing: TrialPlan | undefined, days: number, credits: number, config: TrialConfig) {
  const before = existing?.access ?? {};
  // Keep what the access list set; a reverse trial opens everything, and the
  // standard setup is kept aside so switching back restores it.
  const { trial: _trial, standard: savedStandard, ...currentAccess } = before as Record<string, unknown> & { trial?: unknown; standard?: Record<string, unknown> };
  let access: Record<string, unknown>;
  if (config.model === "reverse") {
    const wasReverse = existing?.config.model === "reverse";
    access = { ...everythingFree(portal), standard: wasReverse ? savedStandard ?? {} : currentAccess, trial: config };
  } else {
    const restored = existing?.config.model === "reverse" ? savedStandard ?? {} : currentAccess;
    access = { ...restored, trial: config };
  }
  const row = { duration_days: days, credits_included: credits, access };
  const db = createAdminClient();
  return existing
    ? db.from("membership_plans").update(row).eq("id", existing.id)
    : db.from("membership_plans").insert({ ...row, name: TRIAL_PLAN_NAME[portal], audience: portal, price_inr: 0, active: false, sort_order: 999, features: [] });
}

/** Trial on/off, length, credits, start, type, reminders, usage end and repeat-trial checks. */
export async function saveTrialSettings(portal: TrialPortal, _prev: AdminActionState, formData: FormData): Promise<AdminActionState> {
  const admin = await requireRole("admin");
  if (!TRIAL_PORTALS.includes(portal)) return { error: "Unknown portal." };

  const days = Number(formData.get("days"));
  const credits = Number(formData.get("credits") || 0);
  if (!Number.isInteger(days) || days < 1 || days > 90) return { error: "Trial length must be a whole number of days, from 1 to 90." };
  if (!Number.isInteger(credits) || credits < 0 || credits > 10000) return { error: "Free credits must be a whole number from 0 to 10,000." };
  const startRaw = String(formData.get("start") ?? "signup");
  const endOn: Record<string, number> = {};
  for (const u of USAGE_END[portal]) {
    const n = Number(formData.get(`end:${u.key}`) || 0);
    if (!Number.isInteger(n) || n < 0 || n > 10000) return { error: `“${u.noun}” must be a whole number (0 = no limit).` };
    if (n > 0) endOn[u.key] = n;
  }

  const existing = (await getTrialPlans())[portal];
  const prev = existing?.config;
  const config: TrialConfig = {
    // Automations and the A/B test are saved on their own tabs.
    ...(prev ?? ({} as TrialConfig)),
    on: formData.get("on") === "on",
    start: startRaw === "approval" || startRaw === "admin" ? startRaw : "signup",
    model: formData.get("model") === "reverse" ? "reverse" : "standard",
    once: formData.get("once") === "on",
    play: String(formData.get("play") ?? "").trim().slice(0, 40) || null,
    remind: { d3: formData.get("r_d3") === "on", last: formData.get("r_last") === "on", end: formData.get("r_end") === "on" },
    endOn,
    guard: { mobile: formData.get("g_mobile") === "on", alias: formData.get("g_alias") === "on" },
    automations: prev?.automations ?? { rescue: { on: false, day: 10, below: 40 }, hot: { on: false, above: 70 }, limit: { on: false }, winback: { on: false, days: 7, coupon: "" } },
    experiment: prev?.experiment ?? { on: false, days: 7, credits: 20, since: null },
  };

  const { error } = await writePlan(portal, existing, days, credits, config);
  if (error) return { error: /audience/.test(error.message) && portal === "agency" ? "Agency plans need migration 0071 first." : error.message };

  // "Everyone on a trial": their end date follows the new length (counted from when they started).
  let moved = 0;
  if (formData.get("apply") === "all" && existing && days !== existing.duration_days) {
    const db = createAdminClient();
    const { data: subs } = await db.from("membership_subscriptions").select("id, profile_id, starts_at").eq("plan_id", existing.id).gt("expires_at", new Date().toISOString()).limit(2000);
    for (const s of (subs ?? []) as { id: string; profile_id: string; starts_at: string }[]) {
      const ends = new Date(new Date(s.starts_at).getTime() + days * 86_400_000).toISOString();
      await db.from("membership_subscriptions").update({ expires_at: ends }).eq("id", s.id);
      await db.from("profiles").update({ membership_expires_at: ends }).eq("id", s.profile_id).eq("membership_plan", existing.name);
      moved++;
    }
  }

  await logAdminAction(admin.id, "trial.settings", {
    entityType: "membership_plan",
    entityId: existing?.id,
    metadata: { portal, before: existing ? { days: existing.duration_days, credits: existing.credits_included, config: existing.config } : null, after: { days, credits, config } },
  });
  refresh();
  const label = TRIAL_PORTAL_LABEL[portal].toLowerCase();
  return { success: config.on ? `Published — new ${label} accounts get a ${days}-day trial${config.start === "admin" ? " when you give it" : ""}${moved ? `; ${moved} running trial${moved === 1 ? "" : "s"} moved to the new length` : ""}.` : `Saved — the ${label} trial is switched off.` };
}

/** Start the access list from a membership plan's access. */
export async function copyFromPlan(portal: TrialPortal, _prev: AdminActionState, formData: FormData): Promise<AdminActionState> {
  const admin = await requireRole("admin");
  const planId = String(formData.get("plan") ?? "");
  const trial = (await getTrialPlans())[portal];
  if (!trial) return { error: "Publish the trial once before copying a plan into it." };
  if (trial.config.model === "reverse") return { error: "A reverse trial opens everything — switch to a standard trial first." };
  const db = createAdminClient();
  const { data: src } = await db.from("membership_plans").select("name, access").eq("id", planId).maybeSingle();
  if (!src) return { error: "Choose a plan to copy." };
  const { trial: _t, standard: _s, billing: _b, ...copied } = (src.access ?? {}) as Record<string, unknown>;
  const { error } = await db.from("membership_plans").update({ access: { ...copied, trial: trial.config } }).eq("id", trial.id);
  if (error) return { error: error.message };
  await logAdminAction(admin.id, "trial.copy_plan", { entityType: "membership_plan", entityId: trial.id, metadata: { portal, from: src.name } });
  refresh();
  return { success: `Copied “${src.name}” — the trial now gives the same access. Fine-tune it below.` };
}

/** Put a portal's trial back to how it was before a past change (from History). */
export async function restoreTrialSettings(portal: TrialPortal, logId: string): Promise<void> {
  const admin = await requireRole("admin");
  const db = createAdminClient();
  const { data: log } = await db.from("admin_audit_log").select("metadata").eq("id", logId).eq("action", "trial.settings").maybeSingle();
  const before = (log?.metadata as { portal?: string; before?: { days: number; credits: number; config: TrialConfig } | null } | null) ?? null;
  if (!before?.before || before.portal !== portal) return;
  const existing = (await getTrialPlans())[portal];
  const { error } = await writePlan(portal, existing, before.before.days, before.before.credits, before.before.config);
  if (error) return;
  await logAdminAction(admin.id, "trial.settings", { entityType: "membership_plan", entityId: existing?.id, metadata: { portal, restoredFrom: logId, before: existing ? { days: existing.duration_days, credits: existing.credits_included, config: existing.config } : null, after: before.before } });
  refresh();
}

/** The four ready-made automations (run once a day by the reminders job). */
export async function saveAutomations(portal: TrialPortal, _prev: AdminActionState, formData: FormData): Promise<AdminActionState> {
  const admin = await requireRole("admin");
  const existing = (await getTrialPlans())[portal];
  if (!existing) return { error: "Publish the trial on the Setup tab first." };
  const num = (k: string, min: number, max: number, d: number) => {
    const n = Number(formData.get(k));
    return Number.isInteger(n) && n >= min && n <= max ? n : d;
  };
  const automations: TrialAutomations = {
    rescue: { on: formData.get("rescue") === "on", day: num("rescue_day", 1, 90, 10), below: num("rescue_below", 1, 100, 40) },
    hot: { on: formData.get("hot") === "on", above: num("hot_above", 1, 100, 70) },
    limit: { on: formData.get("limit") === "on" },
    winback: { on: formData.get("winback") === "on", days: num("winback_days", 1, 90, 7), coupon: String(formData.get("winback_coupon") ?? "").trim().toUpperCase().slice(0, 32) },
  };
  const { error } = await writePlan(portal, existing, existing.duration_days, existing.credits_included, { ...existing.config, automations });
  if (error) return { error: error.message };
  await logAdminAction(admin.id, "trial.automations", { entityType: "membership_plan", entityId: existing.id, metadata: { portal, automations } });
  refresh();
  const on = Object.values(automations).filter((a) => a.on).length;
  return { success: on ? `Saved — ${on} automation${on === 1 ? "" : "s"} run every morning.` : "Saved — all automations are off." };
}

/** Start or stop the A/B test, or make variant B the trial for everyone. */
export async function saveExperiment(portal: TrialPortal, _prev: AdminActionState, formData: FormData): Promise<AdminActionState> {
  const admin = await requireRole("admin");
  const existing = (await getTrialPlans())[portal];
  if (!existing) return { error: "Publish the trial on the Setup tab first." };
  const op = String(formData.get("op") ?? "start");
  const days = Number(formData.get("days"));
  const credits = Number(formData.get("credits") || 0);
  const cfg = existing.config;
  let next: TrialConfig = cfg;
  let planDays = existing.duration_days;
  let planCredits = existing.credits_included;
  if (op === "start") {
    if (!Number.isInteger(days) || days < 1 || days > 90) return { error: "Variant B's length must be 1 to 90 days." };
    if (!Number.isInteger(credits) || credits < 0 || credits > 10000) return { error: "Variant B's credits must be 0 to 10,000." };
    if (days === existing.duration_days && credits === existing.credits_included) return { error: "Make variant B different from the current trial (A)." };
    next = { ...cfg, experiment: { on: true, days, credits, since: new Date().toISOString() } };
  } else if (op === "stop") {
    next = { ...cfg, experiment: { ...cfg.experiment, on: false } };
  } else if (op === "winner") {
    planDays = cfg.experiment.days;
    planCredits = cfg.experiment.credits;
    next = { ...cfg, experiment: { ...cfg.experiment, on: false } };
  }
  const { error } = await writePlan(portal, existing, planDays, planCredits, next);
  if (error) return { error: error.message };
  await logAdminAction(admin.id, `trial.experiment.${op}`, { entityType: "membership_plan", entityId: existing.id, metadata: { portal, experiment: next.experiment } });
  refresh();
  return { success: op === "start" ? "Test started — new trials are split 50 / 50 from now on." : op === "stop" ? "Test stopped — everyone gets the current trial (A)." : "Variant B is now the trial for everyone." };
}

/** Give someone a trial by hand (by e-mail or username). */
export async function giveTrial(_prev: AdminActionState, formData: FormData): Promise<AdminActionState> {
  const admin = await requireRole("admin");
  const who = String(formData.get("who") ?? "").trim().replace(/^@/, "");
  if (!who) return { error: "Enter the person's e-mail or username." };
  const db = createAdminClient();
  let id: string | null = null;
  if (who.includes("@")) {
    const { data } = await db.rpc("find_profiles_by_email", { p_emails: [who.toLowerCase()] });
    id = ((data ?? []) as { profile_id: string }[])[0]?.profile_id ?? null;
  } else {
    const { data } = await db.from("profiles").select("id").ilike("username", who).limit(1).maybeSingle();
    id = (data as { id: string } | null)?.id ?? null;
  }
  if (!id) return { error: "No account found with that e-mail or username." };
  const res = await startTrial(id, "admin");
  if (!res.ok) return { error: res.error };
  await logAdminAction(admin.id, "trial.give", { targetUserId: id, entityType: "profile", entityId: id, metadata: { endsAt: res.endsAt } });
  refresh();
  return { success: `Trial started — it ends on ${new Date(res.endsAt).toLocaleDateString("en-GB", { day: "numeric", month: "long" })}.` };
}

/** Add days to someone's running trial, or end it now (days = 0). */
export async function changeTrial(profileId: string, days: number): Promise<void> {
  const admin = await requireRole("admin");
  const db = createAdminClient();
  const { data: p } = await db.from("profiles").select("membership_plan, membership_expires_at").eq("id", profileId).maybeSingle();
  if (!p?.membership_plan || !Object.values(TRIAL_PLAN_NAME).includes(p.membership_plan)) return;
  const current = p.membership_expires_at ? new Date(p.membership_expires_at).getTime() : Date.now();
  const ends = days > 0 ? new Date(Math.max(current, Date.now()) + days * 86_400_000) : new Date();
  await db.from("profiles").update({ membership_expires_at: ends.toISOString() }).eq("id", profileId);
  const { data: sub } = await db.from("membership_subscriptions").select("id").eq("profile_id", profileId).eq("plan_name", p.membership_plan).order("starts_at", { ascending: false }).limit(1).maybeSingle();
  if (sub) await db.from("membership_subscriptions").update({ expires_at: ends.toISOString() }).eq("id", (sub as { id: string }).id);
  await logAdminAction(admin.id, days > 0 ? "trial.extend" : "trial.end", { targetUserId: profileId, entityType: "profile", entityId: profileId, metadata: { days, endsAt: ends.toISOString() } });
  refresh();
}

/** Send a personal follow-up (written from their activity, edited by the admin) by e-mail and in-app. */
export async function sendNudge(profileId: string, _prev: AdminActionState, formData: FormData): Promise<AdminActionState> {
  const admin = await requireRole("admin");
  const text = String(formData.get("text") ?? "").trim();
  if (text.length < 10) return { error: "Write a short message first." };
  if (text.length > 3000) return { error: "Keep the message under 3,000 characters." };
  const db = createAdminClient();
  const { data: p } = await db.from("profiles").select("account_type, membership_plan").eq("id", profileId).maybeSingle();
  if (!p) return { error: "Account not found." };
  const base = p.account_type === "creator" ? "/creator" : "/brand";
  await notifyProfile(profileId, { category: "account", title: "A message about your free trial", sub: text.split("\n").find((l) => l.trim() && !/^hi\b/i.test(l.trim()))?.slice(0, 140) ?? "From the BrandGills team", link: `${base}/membership`, eyebrow: "Free trial", emailSubject: "About your BrandGills free trial", emailBody: text, ctaLabel: "See plans" });
  await logAdminAction(admin.id, "trial.nudge", { targetUserId: profileId, entityType: "profile", entityId: profileId, metadata: { length: text.length } });
  return { success: "Sent by e-mail and in-app." };
}

export interface TrialAccessRow {
  key: string;
  active: boolean;
  /** Only for the first N days (null = the whole trial). */
  days: number | null;
  /** Quantity cap (null = no limit) and how it counts. */
  limit: number | null;
  per: "total" | "day" | "week";
}

/**
 * The simple "What's in the free trial?" list: Active = free during the trial,
 * Inactive = locked until they buy a plan (a lock point goes back to its normal
 * credit price), plus "for how many days" and "how many".
 */
export async function saveTrialAccess(portal: TrialPortal, rows: TrialAccessRow[], trialDays?: number, on?: boolean): Promise<AdminActionState> {
  const admin = await requireRole("admin");
  if (!TRIAL_PORTALS.includes(portal)) return { error: "Unknown portal." };
  let plan = (await getTrialPlans())[portal];
  const length = Math.round(Number(trialDays ?? plan?.duration_days ?? 14));
  if (!Number.isInteger(length) || length < 1 || length > 90) return { error: "The trial must be from 1 to 90 days." };
  // First save creates the trial; a reverse trial becomes a standard one (its earlier choices come back).
  if (!plan || plan.config.model === "reverse" || (on !== undefined && plan.config.on !== on)) {
    const config: TrialConfig = { ...(plan?.config ?? DEFAULT_TRIAL), model: "standard", on: on ?? plan?.config.on ?? false };
    const { error } = await writePlan(portal, plan, length, plan?.credits_included ?? 20, config);
    if (error) return { error: error.message };
    plan = (await getTrialPlans())[portal];
    if (!plan) return { error: "Couldn't create the trial — please try again." };
  }

  const catalog: FeaturePortal = portal === "creator" ? "creator" : "brand";
  const items = new Map(FEATURE_CATALOG[catalog].flatMap((m) => m.items).concat(FEATURE_EXTRAS.filter((e) => e.portal === catalog)).map((i) => [i.key, i]));
  const prev = (plan.access ?? {}) as Record<string, unknown>;
  // Start from what's stored, then rewrite every row on this list.
  const access: Record<string, unknown> = { ...prev };
  const limits: Record<string, number> = { ...((prev.limits as Record<string, number>) ?? {}) };
  const per: Record<string, string> = { ...((prev.limit_per as Record<string, string>) ?? {}) };
  const days: Record<string, number> = { ...((prev.days as Record<string, number>) ?? {}) };
  for (const r of rows ?? []) {
    const item = items.get(r.key);
    if (!item || item.kind === "core") continue;
    if (r.active) access[r.key] = { mode: "free", credits: 0 };
    else if (item.kind === "rule") delete access[r.key];
    else access[r.key] = { mode: "off", credits: 0 };
    const d = r.days === null ? null : Math.round(Number(r.days));
    if (r.active && d && d >= 1 && d < length) days[r.key] = d;
    else delete days[r.key];
    if (r.key in PLAN_LIMITS) {
      const n = r.limit === null ? null : Math.round(Number(r.limit));
      if (r.active && n !== null) {
        if (!Number.isFinite(n) || n < 1 || n > 1_000_000) return { error: `“${item.title}” — how many must be a whole number from 1 to 1,000,000, or tick No limit.` };
        limits[r.key] = n;
        if (r.per === "day" || r.per === "week") per[r.key] = r.per;
        else delete per[r.key];
      } else {
        delete limits[r.key];
        delete per[r.key];
      }
    }
  }
  const put = (k: string, v: Record<string, unknown>) => {
    if (Object.keys(v).length) access[k] = v;
    else delete access[k];
  };
  put("limits", limits);
  put("limit_per", per);
  put("days", days);

  const { error } = await createAdminClient().from("membership_plans").update({ access, duration_days: length }).eq("id", plan.id);
  if (error) return { error: error.message };
  await logAdminAction(admin.id, "trial.access", { entityType: "membership_plan", entityId: plan.id, metadata: { portal, before: prev, after: access, ...(length !== plan.duration_days ? { days: { from: plan.duration_days, to: length } } : {}) } });
  refresh();
  const active = (rows ?? []).filter((r) => r.active).length;
  return { success: plan.config.on ? `Saved — new ${TRIAL_PORTAL_LABEL[portal].toLowerCase()} accounts get a ${length}-day trial with ${active} feature${active === 1 ? "" : "s"}.` : `Saved — the ${TRIAL_PORTAL_LABEL[portal].toLowerCase()} trial is switched off, so new accounts don't get it yet.` };
}
