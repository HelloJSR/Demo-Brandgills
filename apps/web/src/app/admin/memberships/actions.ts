"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/auth/require-role";
import { logAdminAction } from "@/lib/admin/audit";
import type { AdminActionState } from "@/components/admin/ActionForm";
import { fromAdmin } from "@/lib/format";
import { redirect } from "next/navigation";
import { FEATURE_KEYS, FEATURE_MODES, featureItem, type FeatureMode, PLAN_LIMITS } from "@brandgills/shared";
import { PLAN_RULE_KEYS } from "@/lib/plan-access";
import { createAdminClient } from "@/lib/supabase/admin";
import type { PlanAccess } from "@/lib/plan-access";
import { audienceFromKinds } from "@/lib/plan-audience";
import { BILLING_PERIODS, MAX_CUSTOM_DAYS, type PlanBilling } from "@/lib/plan-billing";

// Create (planId = null) or update a membership plan (§4.10/§4.18 "Create,
// modify, activate, deactivate, and manage membership plans, pricing, and
// associated benefits"). Plans are deactivated rather than deleted so past
// subscriptions keep pointing at a real row.
export async function saveMembershipPlan(planId: string | null, _prev: AdminActionState, formData: FormData): Promise<AdminActionState> {
  const admin = await requireRole("admin");
  const name = String(formData.get("name") ?? "").trim();
  const audience = audienceFromKinds(formData.getAll("audience_kind").map(String));
  // Billing options (BillingFields.tsx): Monthly / Quarterly / Yearly / Custom,
  // each at its own price, entered in the admin currency (AED) and stored in INR.
  // Custom also has its own number of days.
  const customOn = formData.get("bill_custom") === "on";
  const customDays = Math.round(Number(formData.get("custom_days") ?? 0));
  if (customOn && !(customDays >= 1 && customDays <= MAX_CUSTOM_DAYS)) return { error: `Enter how many days the custom option lasts (1 to ${MAX_CUSTOM_DAYS}).` };
  const periods: PlanBilling["periods"] = {};
  for (const p of BILLING_PERIODS) {
    if (formData.get(`bill_${p.key}`) !== "on") continue;
    const raw = String(formData.get(`price_${p.key}`) ?? "").trim();
    const n = Number(raw);
    if (raw === "" || !(n >= 0)) return { error: `Enter the ${p.label.toLowerCase()} price.` };
    periods[p.key] = Math.round(fromAdmin(n) * 100) / 100;
  }
  const firstPeriod = BILLING_PERIODS.find((p) => periods[p.key] !== undefined);
  if (!firstPeriod) return { error: "Tick at least one billing option: Monthly, Quarterly, Yearly or Custom." };
  // Discount per ticked option (blank = no discount): typed as the discount price,
  // or as % off the actual price (offer_mode). Stored as the discount price.
  const offerMode = formData.get("offer_mode") === "pct" ? "pct" : "price";
  const offers: PlanBilling["offers"] = {};
  const offerPct: NonNullable<PlanBilling["pct"]> = {};
  for (const p of BILLING_PERIODS) {
    if (periods[p.key] === undefined) continue;
    const raw = String(formData.get(`offer_${p.key}`) ?? "").trim();
    if (raw === "") continue;
    const typed = Number(raw);
    const listTyped = Number(String(formData.get(`price_${p.key}`) ?? "").trim());
    if (offerMode === "pct") {
      if (!(typed > 0 && typed < 100)) return { error: `The ${p.label.toLowerCase()} discount has to be between 0% and 100%, or empty.` };
      offerPct[p.key] = Math.round(typed * 100) / 100;
      offers[p.key] = Math.round(Number(periods[p.key]) * (1 - typed / 100) * 100) / 100;
      continue;
    }
    if (!(typed >= 0)) return { error: `Enter a valid ${p.label.toLowerCase()} discount price, or leave it empty.` };
    if (typed >= listTyped) return { error: `The ${p.label.toLowerCase()} discount price has to be lower than its actual price.` };
    offers[p.key] = Math.round(fromAdmin(typed) * 100) / 100;
  }
  const billing: PlanBilling = {
    periods,
    offers,
    discount: null,
    ...(periods.custom !== undefined ? { customDays } : {}),
    ...(offerMode === "pct" ? { mode: "pct" as const, pct: offerPct } : {}),
  };
  // The first ticked option is the plan's list price and validity, so older screens still read it right.
  const price = Number(periods[firstPeriod.key]);
  const duration = firstPeriod.key === "custom" ? customDays : firstPeriod.days;
  // Trial (TrialFields.tsx). Stored in access.plan_trial; trial_days keeps older code working.
  const trialOn = formData.get("trial_enabled") === "on";
  const trialMode = formData.get("trial_mode") === "date" ? "date" : "days";
  const trialLen = Math.round(Number(formData.get("trial_days") ?? 7)) || 0;
  const trialEndDate = String(formData.get("trial_end_date") ?? "").trim();
  const trialPaid = formData.get("trial_type") === "paid";
  const trialPrice = trialPaid ? fromAdmin(Number(formData.get("trial_price"))) : 0;
  const trialCard = trialPaid || formData.get("trial_card") === "on";
  const trialConvert = trialCard && formData.get("trial_auto_convert") === "on";
  const trialDays = trialOn ? (trialMode === "days" ? trialLen : Math.max(1, Math.ceil((Date.parse(`${trialEndDate}T23:59:59Z`) - Date.now()) / 86_400_000))) : 0;
  const priceYearly = periods.yearly !== undefined && periods.yearly > 0 ? periods.yearly : null;
  const credits = Math.round(Number(formData.get("credits_included") ?? 0));
  const aiLimitRaw = String(formData.get("ai_monthly_limit") ?? "").trim();
  const features = String(formData.get("features") ?? "")
    .split("\n")
    .map((f) => f.trim())
    .filter(Boolean)
    .slice(0, 20);
  const sortOrder = Math.round(Number(formData.get("sort_order") ?? 0)) || 0;
  const active = formData.get("active") === "on";

  if (!name) return { error: "Give the plan a name." };
  if (!audience) return { error: "Tick at least one: Creator, Brand or Agency." };
  if (!(price >= 0)) return { error: "Enter a valid price." };
  if (!(duration > 0)) return { error: "Validity must be at least 1 day." };
  if (trialOn && trialMode === "days" && !(trialLen >= 1 && trialLen <= 365)) return { error: "The trial can be 1 to 365 days." };
  if (trialOn && trialMode === "date") {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(trialEndDate) || Number.isNaN(Date.parse(`${trialEndDate}T00:00:00Z`))) return { error: "Pick the date the trial ends." };
    if (Date.parse(`${trialEndDate}T23:59:59Z`) <= Date.now()) return { error: "The trial end date has to be in the future." };
    if (trialDays > 365) return { error: "The trial can end at most a year from today." };
  }
  if (trialOn && trialPaid && !(trialPrice > 0)) return { error: "Enter the trial price, or make the trial free." };
  if (!(credits >= 0)) return { error: "Included credits can't be negative." };
  const aiLimit = aiLimitRaw === "" ? null : Math.round(Number(aiLimitRaw));
  if (aiLimit !== null && !(aiLimit >= 0)) return { error: "AI limit must be 0 or more (blank = unlimited)." };

  const row = {
    name,
    audience,
    price_inr: price,
    duration_days: duration,
    credits_included: credits,
    ai_monthly_limit: aiLimit,
    features,
    sort_order: sortOrder,
    active,
  };
  const supabase = await createClient();
  const result = planId
    ? await supabase.from("membership_plans").update(row).eq("id", planId).select("id").single()
    : await supabase.from("membership_plans").insert(row).select("id").single();
  if (result.error) return { error: /audience_check/.test(result.error.message) ? "A plan for more than one kind of account needs migration 0094_plan_audience_mix.sql. Run it in Supabase, then save again." : result.error.message };
  // Turning a plan on from the form also takes it out of drafts (column from migration 0093; ignored before it).
  if (active) await supabase.from("membership_plans").update({ draft: false }).eq("id", result.data.id);
  // The free trial (column from migration 0095). Saved on its own so the rest of the plan saves before it is run.
  const { error: trialError } = await supabase.from("membership_plans").update({ trial_days: Math.min(365, trialDays) }).eq("id", result.data.id);
  if (trialError && trialDays > 0) return { error: "Plan saved, but the free trial needs migration 0095_plan_trial.sql. Run it in Supabase, then save again." };
  // The trial settings, next to the plan's access rules; what the trial switches off or caps (Trial access tab) is kept.
  {
    const db = createAdminClient();
    const { data: cur } = await db.from("membership_plans").select("access").eq("id", result.data.id).maybeSingle();
    const access = (cur?.access && typeof cur.access === "object" ? cur.access : {}) as Record<string, unknown>;
    const prevTrial = (access.plan_trial && typeof access.plan_trial === "object" ? access.plan_trial : {}) as Record<string, unknown>;
    const planTrial = {
      enabled: trialOn,
      mode: trialMode,
      days: trialMode === "days" ? Math.min(365, Math.max(1, trialLen)) : Number(prevTrial.days) || 7,
      endDate: trialMode === "date" ? trialEndDate : (prevTrial.endDate ?? null),
      type: trialPaid ? "paid" : "free",
      priceInr: trialPaid ? Math.round(trialPrice * 100) / 100 : 0,
      card: trialCard,
      autoConvert: trialConvert,
      off: Array.isArray(prevTrial.off) ? prevTrial.off : [],
      limits: prevTrial.limits && typeof prevTrial.limits === "object" ? prevTrial.limits : {},
    };
    // The billing options and discount live next to them (lib/plan-billing.ts).
    const { error: ptError } = await db.from("membership_plans").update({ access: { ...access, plan_trial: planTrial, billing } }).eq("id", result.data.id);
    if (ptError) return { error: /access/.test(ptError.message) ? "Plan saved, but its prices need migration 0059 (plan access)." : ptError.message };
  }
  // The yearly price column (migration 0096) mirrors the yearly option for older screens; skipped quietly without it.
  await supabase.from("membership_plans").update({ price_yearly_inr: priceYearly }).eq("id", result.data.id);

  await logAdminAction(admin.id, planId ? "membership_plan.update" : "membership_plan.create", { entityType: "membership_plan", entityId: planId ?? name, metadata: { ...row, billing } });
  revalidatePath("/admin/memberships");
  revalidatePath("/brand/wallet");
  revalidatePath("/creator/wallet");
  revalidatePath("/brand/membership");
  revalidatePath("/creator/membership");
  // A new plan goes straight on to step 2: choosing what its members get.
  if (!planId) redirect(`/admin/memberships/${result.data.id}/access?created=1`);
  return { success: "Plan updated." };
}

// Trial access (Admin → Membership Plans → plan → Trial access): what is switched
// off and the caps while a member is on this plan's trial. Kept in access.plan_trial.
export async function saveTrialAccess(planId: string, _prev: AdminActionState, formData: FormData): Promise<AdminActionState> {
  const admin = await requireRole("admin");
  const keys = String(formData.get("keys") ?? "")
    .split(",")
    .filter((k) => FEATURE_KEYS.includes(k));
  const off = keys.filter((k) => formData.get(`on:${k}`) !== "on");
  const limits: Record<string, number> = {};
  for (const [key, meta] of Object.entries(PLAN_LIMITS)) {
    const raw = String(formData.get(`limit:${key}`) ?? "").trim();
    if (!raw) continue;
    const n = Number(raw);
    if (!Number.isInteger(n) || n < 1 || n > 1_000_000) return { error: `The trial limit for “${meta.noun}” must be a whole number from 1 to 1,000,000, or empty.` };
    limits[key] = n;
  }
  const db = createAdminClient();
  const { data: before } = await db.from("membership_plans").select("name, access, trial_days").eq("id", planId).maybeSingle();
  if (!before) return { error: "Plan not found." };
  const access = (before.access && typeof before.access === "object" ? before.access : {}) as Record<string, unknown>;
  const prevTrial = (access.plan_trial && typeof access.plan_trial === "object" ? access.plan_trial : { enabled: Number(before.trial_days) > 0, mode: "days", days: Number(before.trial_days) || 7, type: "free", priceInr: 0, card: false, autoConvert: false }) as Record<string, unknown>;
  const { error } = await db.from("membership_plans").update({ access: { ...access, plan_trial: { ...prevTrial, off, limits } } }).eq("id", planId);
  if (error) return { error: /access/.test(error.message) ? "Plan access isn't ready yet (run migration 0059)." : error.message };
  await logAdminAction(admin.id, "membership_plan.trial_access", { entityType: "membership_plan", entityId: planId, metadata: { plan: before.name, off, limits } });
  revalidatePath(`/admin/memberships/${planId}/trial`);
  revalidatePath(`/admin/memberships/${planId}`);
  revalidatePath("/brand", "layout");
  revalidatePath("/creator", "layout");
  const n = off.length + Object.keys(limits).length;
  return { success: n ? `Saved: ${off.length} switched off and ${Object.keys(limits).length} limit${Object.keys(limits).length === 1 ? "" : "s"} during the trial.` : "Saved: the trial gives everything the plan gives." };
}

// Saves which screens / actions a membership plan opens, prices or switches off
// for its members (migration 0059). "default" rows are not stored, so they keep
// following Admin → Access Control. Takes effect for current members at once.
export async function savePlanAccess(planId: string, _prev: AdminActionState, formData: FormData): Promise<AdminActionState> {
  const admin = await requireRole("admin");
  const access: PlanAccess = {};
  for (const key of [...FEATURE_KEYS, ...PLAN_RULE_KEYS.map((k) => `rule.${k}`)]) {
    const mode = String(formData.get(`mode:${key}`) ?? "default");
    if (mode === "default") continue;
    const item = featureItem(key);
    if (!item || (item.kind !== "page" && item.kind !== "action" && item.kind !== "rule")) continue;
    if (!FEATURE_MODES.includes(mode as FeatureMode) || (item.kind === "rule" && mode === "off")) return { error: `Invalid setting for “${item.title}”.` };
    const credits = Number(String(formData.get(`credits:${key}`) ?? "0").trim() || 0);
    if (!Number.isInteger(credits) || credits < 0 || credits > 10000) return { error: `Credits for “${item.title}” must be a whole number from 0 to 10,000.` };
    access[key] = { mode: mode as FeatureMode, credits: mode === "credits" ? credits : 0 };
  }

  // Quantity caps ("up to 10 campaigns"); blank = unlimited.
  const limits: Record<string, number> = {};
  for (const [key, meta] of Object.entries(PLAN_LIMITS)) {
    const raw = String(formData.get(`limit:${key}`) ?? "").trim();
    if (!raw) continue;
    const n = Number(raw);
    if (!Number.isInteger(n) || n < 1 || n > 1_000_000) return { error: `The limit for “${meta.noun}” must be a whole number from 1 to 1,000,000 — or leave it empty for unlimited.` };
    limits[key] = n;
  }
  const toSave: Record<string, unknown> = { ...access };
  if (Object.keys(limits).length) toSave.limits = limits;

  const { data: before } = await createAdminClient().from("membership_plans").select("name, access").eq("id", planId).maybeSingle();
  if (!before) return { error: "Plan not found." };
  // A trial plan (Admin → Trial Version) keeps its trial settings next to the access rules.
  const prev = (before.access ?? {}) as Record<string, unknown>;
  if (prev.trial) toSave.trial = prev.trial;
  if (prev.standard) toSave.standard = prev.standard;
  if (prev.days) toSave.days = prev.days;
  if (prev.limit_per) toSave.limit_per = prev.limit_per;
  if (prev.plan_trial) toSave.plan_trial = prev.plan_trial;
  if (prev.billing) toSave.billing = prev.billing;
  const { error } = await createAdminClient().from("membership_plans").update({ access: toSave }).eq("id", planId);
  if (error) {
    return { error: /access/.test(error.message) ? "Plan access isn't ready yet (run migration 0059)." : error.message };
  }

  await logAdminAction(admin.id, "membership_plan.access", { entityType: "membership_plan", entityId: planId, metadata: { plan: before.name, before: before.access, after: toSave } });
  revalidatePath("/admin/memberships");
  revalidatePath("/admin/trial");
  revalidatePath(`/admin/memberships/${planId}/access`);
  revalidatePath("/creator", "layout");
  revalidatePath("/brand", "layout");
  const n = Object.keys(access).length + Object.keys(limits).length;
  return { success: n ? `Saved — ${n} custom setting${n === 1 ? "" : "s"} are live for this plan's members.` : "Saved — this plan now follows the default access everywhere." };
}

// Quick state from the plan card: live (shown to users), hidden, or draft
// (still being prepared; also hidden). Draft needs migration 0093.
export async function setPlanState(planId: string, state: "live" | "hidden" | "draft"): Promise<AdminActionState> {
  const admin = await requireRole("admin");
  const supabase = await createClient();
  const row = state === "live" ? { active: true, draft: false } : state === "hidden" ? { active: false, draft: false } : { active: false, draft: true };
  let { error } = await supabase.from("membership_plans").update(row).eq("id", planId);
  if (error && /draft/.test(error.message)) {
    if (state === "draft") return { error: "Drafts need migration 0093_pause_and_draft.sql. Run it in Supabase, then try again." };
    ({ error } = await supabase.from("membership_plans").update({ active: row.active }).eq("id", planId));
  }
  if (error) return { error: error.message };
  await logAdminAction(admin.id, `membership_plan.${state}`, { entityType: "membership_plan", entityId: planId });
  revalidatePath("/admin/memberships");
  revalidatePath("/brand/wallet");
  revalidatePath("/creator/wallet");
  return { success: state === "live" ? "Plan is live: users can see and buy it." : state === "hidden" ? "Plan hidden from users. Current members keep it until it expires." : "Plan moved to drafts." };
}

// Deletes a plan nobody is on right now. Past purchases keep their plan name
// (membership_subscriptions.plan_id goes empty), so reports stay correct.
export async function deleteMembershipPlan(planId: string): Promise<AdminActionState> {
  const admin = await requireRole("admin");
  const db = createAdminClient();
  const { data: plan } = await db.from("membership_plans").select("id, name").eq("id", planId).maybeSingle();
  if (!plan) return { error: "Plan not found." };
  const { count } = await db.from("profiles").select("id", { count: "exact", head: true }).eq("membership_plan", plan.name).gt("membership_expires_at", new Date().toISOString());
  if (count) return { error: `${count} member${count === 1 ? " is" : "s are"} on this plan right now, so it can't be deleted. Hide it instead: they keep it until it expires and nobody new can buy it.` };
  const { error } = await db.from("membership_plans").delete().eq("id", planId);
  if (error) return { error: error.message };
  await logAdminAction(admin.id, "membership_plan.delete", { entityType: "membership_plan", entityId: planId, metadata: { name: plan.name } });
  revalidatePath("/admin/memberships");
  revalidatePath("/brand/wallet");
  revalidatePath("/creator/wallet");
  return { success: `"${plan.name}" deleted.` };
}

// The same, from the plan's edit page: back to the plans list once it is gone.
export async function deleteMembershipPlanFromEdit(planId: string): Promise<AdminActionState> {
  const result = await deleteMembershipPlan(planId);
  if (result?.error) return result;
  redirect("/admin/memberships");
}

// Copies a plan with everything set on it (prices, discounts, trial, access
// rules, credits, benefits, country prices) as a draft named "<name> (copy)", then opens the
// copy to edit. Nobody can buy the copy until it is published.
export async function duplicateMembershipPlan(planId: string): Promise<AdminActionState> {
  const admin = await requireRole("admin");
  const db = createAdminClient();
  const { data: plan } = await db.from("membership_plans").select("*").eq("id", planId).maybeSingle();
  if (!plan) return { error: "That plan doesn't exist any more." };
  // A name no other plan has: members' plans are matched by name.
  const { data: named } = await db.from("membership_plans").select("name");
  const taken = new Set(((named ?? []) as { name: string }[]).map((p) => p.name.toLowerCase()));
  const root = `${String(plan.name).replace(/ \(copy(?: \d+)?\)$/, "")} (copy`;
  let name = `${root})`;
  for (let n = 2; taken.has(name.toLowerCase()); n++) name = `${root} ${n})`;
  const copy: Record<string, unknown> = { ...plan, name, active: false, draft: true };
  delete copy.id;
  delete copy.created_at;
  delete copy.updated_at;
  let { data: made, error } = await db.from("membership_plans").insert(copy).select("id").single();
  // Before migration 0093 there is no draft column: the copy is just hidden.
  if (error && /draft/.test(error.message)) {
    delete copy.draft;
    ({ data: made, error } = await db.from("membership_plans").insert(copy).select("id").single());
  }
  if (error || !made) return { error: error?.message ?? "Couldn't copy the plan." };
  // Its own prices per country (Country Pricing) come along too.
  const { data: local } = await db.from("country_prices").select("country, amount, currency, hidden").eq("item_type", "membership").eq("item_id", planId);
  if (local?.length) {
    const now = new Date().toISOString();
    await db.from("country_prices").insert(local.map((r) => ({ ...r, item_type: "membership", item_id: made.id, updated_by: admin.id, updated_at: now })));
  }
  await logAdminAction(admin.id, "membership_plan.duplicate", { entityType: "membership_plan", entityId: made.id, metadata: { from: plan.id, fromName: plan.name, name } });
  revalidatePath("/admin/memberships", "layout");
  redirect(`/admin/memberships/${made.id}?copied=1`);
}
