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

// Create (planId = null) or update a membership plan (§4.10/§4.18 "Create,
// modify, activate, deactivate, and manage membership plans, pricing, and
// associated benefits"). Plans are deactivated rather than deleted so past
// subscriptions keep pointing at a real row.
export async function saveMembershipPlan(planId: string | null, _prev: AdminActionState, formData: FormData): Promise<AdminActionState> {
  const admin = await requireRole("admin");
  const name = String(formData.get("name") ?? "").trim();
  const audience = String(formData.get("audience") ?? "all");
  // Entered in the admin currency (AED); stored in INR.
  const price = fromAdmin(Number(formData.get("price")));
  const duration = Math.round(Number(formData.get("duration_days")));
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
  if (!["creator", "brand", "agency", "all"].includes(audience)) return { error: "Choose who the plan is for." };
  if (!(price >= 0)) return { error: "Enter a valid price." };
  if (!(duration > 0)) return { error: "Duration must be at least 1 day." };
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
  if (result.error) return { error: result.error.message };

  await logAdminAction(admin.id, planId ? "membership_plan.update" : "membership_plan.create", { entityType: "membership_plan", entityId: planId ?? name, metadata: row });
  revalidatePath("/admin/memberships");
  revalidatePath("/brand/wallet");
  revalidatePath("/creator/wallet");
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
