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
import { BILLING_PERIODS, type PlanBilling, type PlanDiscount } from "@/lib/plan-billing";

// Create (planId = null) or update a membership plan (§4.10/§4.18 "Create,
// modify, activate, deactivate, and manage membership plans, pricing, and
// associated benefits"). Plans are deactivated rather than deleted so past
// subscriptions keep pointing at a real row.
export async function saveMembershipPlan(planId: string | null, _prev: AdminActionState, formData: FormData): Promise<AdminActionState> {
  const admin = await requireRole("admin");
  const name = String(formData.get("name") ?? "").trim();
  const audience = audienceFromKinds(formData.getAll("audience_kind").map(String));
  // Billing options (BillingFields.tsx): Monthly / Quarterly / Yearly, each at
  // its own price, entered in the admin currency (AED) and stored in INR.
  const periods: PlanBilling["periods"] = {};
  for (const p of BILLING_PERIODS) {
    if (formData.get(`bill_${p.key}`) !== "on") continue;
    const raw = String(formData.get(`price_${p.key}`) ?? "").trim();
    const n = Number(raw);
    if (raw === "" || !(n >= 0)) return { error: `Enter the ${p.label.toLowerCase()} price.` };
    periods[p.key] = Math.round(fromAdmin(n) * 100) / 100;
  }
  const firstPeriod = BILLING_PERIODS.find((p) => periods[p.key] !== undefined);
  if (!firstPeriod) return { error: "Tick at least one billing option: Monthly, Quarterly or Yearly." };
  const discountType = String(formData.get("discount_type") ?? "none");
  const discountRaw = Number(formData.get("discount_value"));
  let discount: PlanDiscount | null = null;
  if (discountType === "pct" || discountType === "amount") {
    if (!(discountRaw > 0)) return { error: "Enter the discount, or choose No discount." };
    if (discountType === "pct" && discountRaw >= 100) return { error: "A % discount has to be below 100%." };
    discount = { type: discountType, value: discountType === "pct" ? Math.round(discountRaw * 100) / 100 : Math.round(fromAdmin(discountRaw) * 100) / 100 };
    if (discountType === "amount" && Object.values(periods).some((v) => Number(v) > 0 && discount!.value >= Number(v))) return { error: "The discount amount has to be less than every ticked price." };
  }
  const billing: PlanBilling = { periods, discount };
  // The first ticked option is the plan's list price and validity, so older screens still read it right.
  const price = Number(periods[firstPeriod.key]);
  const duration = firstPeriod.days;
  const trialDays = Math.round(Number(formData.get("trial_days") ?? 0)) || 0;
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
  if (!(trialDays >= 0 && trialDays <= 365)) return { error: "The free trial can be 0 to 365 days." };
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
  const { error: trialError } = await supabase.from("membership_plans").update({ trial_days: trialDays }).eq("id", result.data.id);
  if (trialError && trialDays > 0) return { error: "Plan saved, but the free trial needs migration 0095_plan_trial.sql. Run it in Supabase, then save again." };
  // The billing options and discount, next to the plan's access rules (lib/plan-billing.ts).
  {
    const db = createAdminClient();
    const { data: cur } = await db.from("membership_plans").select("access").eq("id", result.data.id).maybeSingle();
    const access = (cur?.access && typeof cur.access === "object" ? cur.access : {}) as Record<string, unknown>;
    const { error: billError } = await db.from("membership_plans").update({ access: { ...access, billing } }).eq("id", result.data.id);
    if (billError) return { error: /access/.test(billError.message) ? "Plan saved, but its prices need migration 0059 (plan access)." : billError.message };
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
