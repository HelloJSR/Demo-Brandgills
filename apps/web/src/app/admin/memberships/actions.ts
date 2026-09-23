"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/auth/require-role";
import { logAdminAction } from "@/lib/admin/audit";
import type { AdminActionState } from "@/components/admin/ActionForm";
import { fromAdmin } from "@/lib/format";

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
  if (!["creator", "brand", "all"].includes(audience)) return { error: "Choose who the plan is for." };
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
  const { error } = planId ? await supabase.from("membership_plans").update(row).eq("id", planId) : await supabase.from("membership_plans").insert(row);
  if (error) return { error: error.message };

  await logAdminAction(admin.id, planId ? "membership_plan.update" : "membership_plan.create", { entityType: "membership_plan", entityId: planId ?? name, metadata: row });
  revalidatePath("/admin/memberships");
  revalidatePath("/brand/wallet");
  revalidatePath("/creator/wallet");
  return { success: planId ? "Plan updated." : "Plan created." };
}
