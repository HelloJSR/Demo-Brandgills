"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/auth/require-role";
import { logAdminAction } from "@/lib/admin/audit";
import { ACCESS_HIDE_FIELDS, ACCESS_RULE_KEYS, mergePlatformSettings, type AccessRuleConfig, type AccessRuleKey } from "@brandgills/shared";
import type { AdminActionState } from "@/components/admin/ActionForm";

// Saves one Access Control lock point: locked on/off, unlock price, plus the
// rule-specific options (hidden creator details, whether chat contact
// sharing can be unlocked at all).
export async function saveAccessRule(key: AccessRuleKey, _prev: AdminActionState, formData: FormData): Promise<AdminActionState> {
  const admin = await requireRole("admin");
  if (!ACCESS_RULE_KEYS.includes(key)) return { error: "Unknown rule." };

  const locked = formData.get("locked") === "on";
  const creditsRaw = String(formData.get("credits") ?? "0").trim();
  const credits = Number(creditsRaw);
  if (!Number.isInteger(credits) || credits < 0 || credits > 10000) return { error: "Credits must be a whole number from 0 to 10,000." };

  const next: AccessRuleConfig = { locked, credits };
  if (key === "creator_profile") {
    next.hide = ACCESS_HIDE_FIELDS.filter((f) => formData.get(`hide_${f}`) === "on");
  }
  if (key === "chat_contact") {
    next.allow_unlock = formData.get("allow_unlock") === "on";
  }

  const supabase = await createClient();
  const { data: row } = await supabase.from("platform_settings").select("settings").eq("id", true).maybeSingle();
  const stored = (row?.settings ?? {}) as Record<string, unknown>;
  const before = mergePlatformSettings(stored).access[key];
  const access = { ...((stored.access as Record<string, unknown>) ?? {}), [key]: next };

  const { error } = await supabase
    .from("platform_settings")
    .upsert({ id: true, settings: { ...stored, access }, updated_at: new Date().toISOString(), updated_by: admin.id });
  if (error) return { error: error.message };

  await logAdminAction(admin.id, "settings.access", { entityType: "access_rule", entityId: key, metadata: { before, after: next } });
  revalidatePath("/admin/access");
  revalidatePath("/creator", "layout");
  revalidatePath("/brand", "layout");
  return { success: "Saved — live for everyone now." };
}
