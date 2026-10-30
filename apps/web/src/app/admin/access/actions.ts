"use server";

import { invalidatePlatformSettings } from "@/lib/platform-settings";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/auth/require-role";
import { logAdminAction } from "@/lib/admin/audit";
import {
  ACCESS_HIDE_FIELDS,
  ACCESS_RULE_KEYS,
  FEATURE_CATALOG,
  FEATURE_EXTRAS,
  FEATURE_MODES,
  featureModules,
  mergePlatformSettings,
  type AccessRuleConfig,
  type AccessRuleKey,
  type FeatureMode,
  type FeaturePortal,
} from "@brandgills/shared";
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
  invalidatePlatformSettings();

  await logAdminAction(admin.id, "settings.access", { entityType: "access_rule", entityId: key, metadata: { before, after: next } });
  revalidatePath("/admin/access");
  revalidatePath("/creator", "layout");
  revalidatePath("/brand", "layout");
  return { success: "Saved — live for everyone now." };
}

// Saves the whole feature matrix for one portal in one go: every page/action
// feature's mode (free / credits / off) + credit price, and the lock points
// (ACCESS_RULES) that appear in that portal's modules. Rule-specific extras
// (hidden creator details, chat contact unlocking) keep their current values
// — they're edited on the rule's own page.
export async function saveFeatureMatrix(portal: FeaturePortal, _prev: AdminActionState, formData: FormData): Promise<AdminActionState> {
  const admin = await requireRole("admin");
  if (!(portal in FEATURE_CATALOG)) return { error: "Unknown portal." };

  const supabase = await createClient();
  const { data: row } = await supabase.from("platform_settings").select("settings").eq("id", true).maybeSingle();
  const stored = (row?.settings ?? {}) as Record<string, unknown>;
  const current = mergePlatformSettings(stored);
  const features = { ...current.features };
  const access = { ...current.access };
  const readCredits = (name: string) => {
    const n = Number(String(formData.get(name) ?? "0").trim() || 0);
    return Number.isInteger(n) && n >= 0 && n <= 10000 ? n : null;
  };

  for (const item of featureModules(portal, current.feature_extras.added).flatMap((m) => m.items)) {
    if (item.kind === "page" || item.kind === "action") {
      const mode = String(formData.get(`mode:${item.key}`) ?? "free") as FeatureMode;
      const credits = readCredits(`credits:${item.key}`);
      if (!FEATURE_MODES.includes(mode)) return { error: `Invalid setting for “${item.title}”.` };
      if (credits === null) return { error: `Credits for “${item.title}” must be a whole number from 0 to 10,000.` };
      features[item.key] = { mode, credits };
    } else if (item.kind === "rule" && item.rule) {
      const mode = String(formData.get(`mode:${item.key}`) ?? "free");
      const credits = readCredits(`credits:${item.key}`);
      if (credits === null) return { error: `Credits for “${item.title}” must be a whole number from 0 to 10,000.` };
      access[item.rule] = { ...access[item.rule], locked: mode === "credits", credits };
    }
  }

  const { error } = await supabase
    .from("platform_settings")
    .upsert({ id: true, settings: { ...stored, features, access }, updated_at: new Date().toISOString(), updated_by: admin.id });
  if (error) return { error: error.message };
  invalidatePlatformSettings();

  await logAdminAction(admin.id, "settings.feature_access", { entityType: "feature_matrix", entityId: portal, metadata: { features, access } });
  revalidatePath("/admin/access");
  revalidatePath("/creator", "layout");
  revalidatePath("/brand", "layout");
  return { success: `${portal === "creator" ? "Creator" : "Brand"} portal access saved — live for everyone now.` };
}

// Agency Portal: the Brand Portal's functions, priced for agencies on their own.
// Only what differs from the Brand Portal setting is stored, so anything left
// the same keeps following the Brand Portal.
export async function saveAgencyMatrix(_prev: AdminActionState, formData: FormData): Promise<AdminActionState> {
  const admin = await requireRole("admin");
  const supabase = await createClient();
  const { data: row } = await supabase.from("platform_settings").select("settings").eq("id", true).maybeSingle();
  const stored = (row?.settings ?? {}) as Record<string, unknown>;
  const current = mergePlatformSettings(stored);
  const readCredits = (name: string) => {
    const n = Number(String(formData.get(name) ?? "0").trim() || 0);
    return Number.isInteger(n) && n >= 0 && n <= 10000 ? n : null;
  };

  const agency: Record<string, { mode: FeatureMode; credits: number }> = {};
  for (const item of featureModules("brand", current.feature_extras.added).flatMap((m) => m.items)) {
    if (item.kind === "core") continue;
    const mode = String(formData.get(`mode:${item.key}`) ?? "free");
    const credits = readCredits(`credits:${item.key}`);
    if (credits === null) return { error: `Credits for “${item.title}” must be a whole number from 0 to 10,000.` };
    if (item.kind === "rule" && item.rule) {
      const base = current.access[item.rule];
      const same = (mode === "credits") === base.locked && (mode !== "credits" || credits === base.credits);
      if (!same) agency[item.key] = { mode: mode === "credits" ? "credits" : "free", credits };
    } else {
      if (!FEATURE_MODES.includes(mode as FeatureMode)) return { error: `Invalid setting for “${item.title}”.` };
      const base = current.features[item.key] ?? { mode: "free", credits: 0 };
      if (mode !== base.mode || (mode === "credits" && credits !== base.credits)) agency[item.key] = { mode: mode as FeatureMode, credits };
    }
  }

  const { error } = await supabase
    .from("platform_settings")
    .upsert({ id: true, settings: { ...stored, agency_features: agency }, updated_at: new Date().toISOString(), updated_by: admin.id });
  if (error) return { error: error.message };
  invalidatePlatformSettings();

  await logAdminAction(admin.id, "settings.feature_access", { entityType: "feature_matrix", entityId: "agency", metadata: { agency_features: agency } });
  revalidatePath("/admin/access");
  revalidatePath("/brand", "layout");
  return { success: "Agency portal access saved — live for agencies now." };
}

// -----------------------------------------------------------------------
// "Add a function": bring one of the smaller optional functions
// (FEATURE_EXTRAS) under Access Control, or take it back out (→ free).
// -----------------------------------------------------------------------
export async function setFeatureExtra(key: string, add: boolean, _prev: AdminActionState, formData: FormData): Promise<AdminActionState> {
  const admin = await requireRole("admin");
  const pick = add ? String(formData.get("extra_key") ?? key) : key;
  const extra = FEATURE_EXTRAS.find((e) => e.key === pick);
  if (!extra) return { error: add ? "Choose a function to add." : "Unknown function." };

  const supabase = await createClient();
  const { data: row } = await supabase.from("platform_settings").select("settings").eq("id", true).maybeSingle();
  const stored = (row?.settings ?? {}) as Record<string, unknown>;
  const current = mergePlatformSettings(stored);
  const added = new Set(current.feature_extras.added);
  if (add) added.add(pick);
  else added.delete(pick);
  const features = { ...current.features };
  // A freshly added function starts Free; removing it forgets its setting.
  if (add) features[pick] = features[pick] ?? { mode: "free", credits: 0 };
  else delete features[pick];

  const { error } = await supabase
    .from("platform_settings")
    .upsert({ id: true, settings: { ...stored, features, feature_extras: { added: [...added] } }, updated_at: new Date().toISOString(), updated_by: admin.id });
  if (error) return { error: error.message };
  invalidatePlatformSettings();
  await logAdminAction(admin.id, add ? "settings.feature_extra_add" : "settings.feature_extra_remove", { entityType: "feature", entityId: pick });
  revalidatePath("/admin/access");
  revalidatePath("/creator", "layout");
  revalidatePath("/brand", "layout");
  return { success: add ? `“${extra.title}” added — set it below and save.` : `“${extra.title}” removed — it's free for everyone again.` };
}
