"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/auth/require-role";
import { logAdminAction } from "@/lib/admin/audit";
import { invalidatePlatformSettings } from "@/lib/platform-settings";
import { CAMPAIGN_TYPES, MAX_OVERRIDE_LEVELS, mergePlatformSettings, type PlatformSettings } from "@brandgills/shared";
import type { AdminActionState } from "@/components/admin/ActionForm";
import { fromAdmin } from "@/lib/format";

type Section = keyof PlatformSettings;

function num(fd: FormData, key: string, { min = 0, max = Number.MAX_SAFE_INTEGER, int = false } = {}): number | string {
  const raw = String(fd.get(key) ?? "").trim();
  const n = Number(raw);
  if (raw === "" || !Number.isFinite(n)) return `Enter a number for "${key.replace(/_/g, " ")}".`;
  if (n < min || n > max) return `"${key.replace(/_/g, " ")}" must be between ${min} and ${max}.`;
  return int ? Math.round(n) : n;
}
const bool = (fd: FormData, key: string) => fd.get(key) === "on";
const text = (fd: FormData, key: string) => String(fd.get(key) ?? "").trim();

// Parses one settings section from its form. Returns the new section value,
// or an error message string.
function parseSection(section: Section, fd: FormData): object | string {
  switch (section) {
    case "general": {
      const timeout = num(fd, "session_timeout_minutes", { min: 5, max: 1440, int: true });
      if (typeof timeout === "string") return timeout;
      const email = text(fd, "support_email");
      if (email && !/^\S+@\S+\.\S+$/.test(email)) return "Enter a valid support e-mail.";
      return {
        platform_name: text(fd, "platform_name") || "BrandGills",
        support_email: email,
        support_phone: text(fd, "support_phone"),
        maintenance_mode: bool(fd, "maintenance_mode"),
        session_timeout_minutes: timeout,
      };
    }
    case "commission": {
      const def = num(fd, "default_pct", { min: 0, max: 100 });
      if (typeof def === "string") return def;
      const byType: Record<string, number> = {};
      for (const t of CAMPAIGN_TYPES) {
        const raw = text(fd, `type_${t}`);
        if (!raw) continue;
        const n = Number(raw);
        if (!Number.isFinite(n) || n < 0 || n > 100) return `Commission for ${t.replace(/_/g, " ")} must be 0–100.`;
        byType[t] = n;
      }
      return { default_pct: def, by_campaign_type: byType };
    }
    case "payouts": {
      // Entered in the admin currency (AED); stored in INR.
      const min = num(fd, "min_withdrawal", { min: 0 });
      if (typeof min === "string") return min;
      return { min_withdrawal_inr: fromAdmin(min) };
    }
    case "credits": {
      // Credit validity has its own small form (Admin → Pricing → Payout
      // rules); the unlock prices moved to Access Control.
      if (fd.has("validity_days")) {
        const days = num(fd, "validity_days", { min: 0, max: 3650, int: true });
        if (typeof days === "string") return days;
        return { validity_days: days };
      }
      const unlock = num(fd, "unlock_creator", { min: 0, max: 10000, int: true });
      const paid = num(fd, "reveal_paid_campaign_brand", { min: 0, max: 10000, int: true });
      const barter = num(fd, "reveal_barter_campaign_brand", { min: 0, max: 10000, int: true });
      for (const v of [unlock, paid, barter]) if (typeof v === "string") return v;
      return { unlock_creator: unlock, reveal_paid_campaign_brand: paid, reveal_barter_campaign_brand: barter };
    }
    case "ai": {
      const limit = num(fd, "free_monthly_limit", { min: 0, int: true });
      if (typeof limit === "string") return limit;
      return {
        provider: text(fd, "provider") || "openai",
        text_model: text(fd, "text_model"),
        image_model: text(fd, "image_model"),
        video_model: text(fd, "video_model"),
        enabled: bool(fd, "enabled"),
        free_monthly_limit: limit,
      };
    }
    case "features":
    case "access":
      // Saved from Admin → Access Control (saveFeatureMatrix / saveAccessRule).
      return "Access rules are managed on the Access Control page.";
    case "notifications":
      return { email: bool(fd, "email"), whatsapp: bool(fd, "whatsapp"), sms: bool(fd, "sms"), push: bool(fd, "push") };
    case "sales": {
      const pct = num(fd, "default_commission_pct", { min: 0, max: 100 });
      if (typeof pct === "string") return pct;
      // Team override levels: level 1…N, read in order; the first blank one
      // ends the chain (so levels can't have gaps).
      const overrides: number[] = [];
      for (let level = 1; level <= MAX_OVERRIDE_LEVELS; level++) {
        const raw = text(fd, `override_${level}`);
        if (raw === "") break;
        const v = Number(raw);
        if (!Number.isFinite(v) || v < 0 || v > 100) return `Level ${level} must be between 0 and 100%.`;
        overrides.push(v);
      }
      const total = pct + overrides.reduce((s, v) => s + v, 0);
      if (total > 100) return `Direct + team commissions add up to ${total}% of a sale — keep the total at or below 100%.`;
      return { default_commission_pct: pct, override_pcts: overrides };
    }
  }
}

export async function savePlatformSettings(section: Section, _prev: AdminActionState, formData: FormData): Promise<AdminActionState> {
  const admin = await requireRole("admin");
  const parsed = parseSection(section, formData);
  if (typeof parsed === "string") return { error: parsed };

  const supabase = await createClient();
  const { data: row } = await supabase.from("platform_settings").select("settings").eq("id", true).maybeSingle();
  const current = mergePlatformSettings(row?.settings);
  // Credits is saved from more than one form, so keep the fields a form doesn't send.
  const next = { ...current, [section]: section === "credits" ? { ...current.credits, ...parsed } : parsed };

  const { error } = await supabase
    .from("platform_settings")
    .upsert({ id: true, settings: next, updated_at: new Date().toISOString(), updated_by: admin.id });
  if (error) return { error: error.message };
  invalidatePlatformSettings();

  await logAdminAction(admin.id, `settings.${section}`, { entityType: "platform_settings", entityId: section, metadata: { before: current[section], after: parsed } });

  revalidatePath("/admin", "layout");
  revalidatePath("/brand", "layout");
  revalidatePath("/creator", "layout");
  return { success: "Saved." };
}
