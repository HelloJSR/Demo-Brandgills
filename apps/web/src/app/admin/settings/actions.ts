"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireRole } from "@/lib/auth/require-role";
import { logAdminAction } from "@/lib/admin/audit";
import { invalidatePlatformSettings } from "@/lib/platform-settings";
import { CAMPAIGN_TYPES, DEFAULT_INVOICE_FORMAT, MAX_OVERRIDE_LEVELS, mergePlatformSettings, type InvoiceFormat, type PlatformSettings } from "@brandgills/shared";
import { cleanInvoiceFormat } from "@/lib/invoice-format";
import { cleanAgreementTemplates } from "@/lib/agreement-template";
import { contactDetailsError } from "@/lib/creator-privacy";
import { AGREEMENT_USE_FOR } from "@brandgills/shared";
import type { AdminActionState } from "@/components/admin/ActionForm";
import { fromAdmin } from "@/lib/format";

type Section = Exclude<keyof PlatformSettings, "niches">;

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
    case "agreements": {
      // Admin → Agreement Templates sends every template as JSON.
      let raw: unknown;
      try {
        raw = JSON.parse(text(fd, "agreements_json") || "[]");
      } catch {
        return "Couldn't read the templates. Refresh and try again.";
      }
      const templates = cleanAgreementTemplates(raw);
      if (!templates.length) return "Keep at least one template.";
      const used = new Set<string>();
      for (const t of templates) {
        if (used.has(t.use_for)) return `Two templates are set for "${AGREEMENT_USE_FOR.find((u) => u.value === t.use_for)?.label}". Choose a different use for one of them.`;
        used.add(t.use_for);
        const bad = contactDetailsError(Object.fromEntries(t.sections.map((s) => [`"${s.title}" in ${t.name}`, s.text])));
        if (bad) return bad;
      }
      return { templates };
    }
    case "invoice": {
      // Admin → Finance → Invoices → Invoice Settings sends the whole layout as JSON.
      let raw: { format?: Partial<InvoiceFormat>; countries?: Record<string, Partial<InvoiceFormat>> };
      try {
        raw = JSON.parse(text(fd, "invoice_json") || "{}");
      } catch {
        return "Couldn't read the invoice settings. Refresh and try again.";
      }
      const format = { ...DEFAULT_INVOICE_FORMAT, ...cleanInvoiceFormat(raw.format) };
      if (format.email && !/^\S+@\S+\.\S+$/.test(format.email)) return "Enter a valid invoice e-mail.";
      const countries: Record<string, Partial<InvoiceFormat>> = {};
      for (const [code, own] of Object.entries(raw.countries ?? {})) {
        if (!/^[A-Z]{2}$/.test(code)) continue;
        const clean = cleanInvoiceFormat(own);
        if (Object.keys(clean).length) countries[code] = clean;
      }
      return { format, countries };
    }
    case "creator_refer": {
      let url = String(fd.get("url") ?? "").trim().slice(0, 500);
      if (url && !/^https?:\/\//i.test(url)) url = `https://${url}`;
      if (url) {
        try {
          new URL(url);
        } catch {
          return "The landing page link doesn’t look right.";
        }
      }
      return {
        enabled: fd.get("enabled") === "on",
        url,
        title: String(fd.get("title") ?? "").trim().slice(0, 60) || "Refer & Earn",
        text: String(fd.get("text") ?? "").trim().slice(0, 400),
      };
    }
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
        self_password_reset: bool(fd, "self_password_reset"),
      };
    }
    case "commission": {
      const creator = num(fd, "creator_pct", { min: 0, max: 100 });
      if (typeof creator === "string") return creator;
      const brand = num(fd, "brand_pct", { min: 0, max: 100 });
      if (typeof brand === "string") return brand;
      // Agency fee: blank = agencies pay the brand fee.
      const agencyRaw = text(fd, "agency_pct");
      const agency = agencyRaw === "" ? null : num(fd, "agency_pct", { min: 0, max: 100 });
      if (typeof agency === "string") return agency;
      return { default_pct: creator, brand_pct: brand, agency_pct: agency, by_campaign_type: {} };
    }
    case "payouts": {
      // Entered in the admin currency (AED); stored in INR.
      const min = num(fd, "min_withdrawal", { min: 0 });
      if (typeof min === "string") return min;
      const salesMin = num(fd, "sales_min_payout", { min: 0 });
      if (typeof salesMin === "string") return salesMin;
      const salesPct = num(fd, "sales_fee_pct", { min: 0, max: 50 });
      if (typeof salesPct === "string") return salesPct;
      const salesFlat = num(fd, "sales_fee_flat", { min: 0 });
      if (typeof salesFlat === "string") return salesFlat;
      return {
        min_withdrawal_inr: fromAdmin(min),
        // The creator fee (Platform fees) is what a withdrawal costs now; this old separate fee stays off.
        withdrawal_fee_pct: 0,
        withdrawal_fee_flat_inr: 0,
        sales_min_payout_inr: fromAdmin(salesMin),
        sales_fee_pct: salesPct,
        sales_fee_flat_inr: fromAdmin(salesFlat),
      };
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
    case "feature_extras":
    case "agency_features":
    case "access":
      // Saved from Admin → Access Control (saveFeatureMatrix / saveAccessRule).
      return "Access rules are managed on the Access Control page.";
    case "verification":
      // Structured lists — saved by saveVerificationDocs (Admin → Verifications → Document requirements).
      return "Document requirements are saved from their own page.";
    case "branding":
      // Has file uploads — saved by saveBranding below.
      return "Branding is saved from the Branding page.";
    case "billing": {
      const tax = num(fd, "tax_pct", { min: 0, max: 50 });
      if (typeof tax === "string") return tax;
      const iban = text(fd, "bank_iban").replace(/\s+/g, "").toUpperCase();
      const bic = text(fd, "bank_bic").replace(/\s+/g, "").toUpperCase();
      if (iban && !/^[A-Z]{2}\d{2}[A-Z0-9]{10,30}$/.test(iban)) return "That IBAN doesn't look right.";
      if (bic && !/^[A-Z]{6}[A-Z0-9]{2}([A-Z0-9]{3})?$/.test(bic)) return "Enter an 8 or 11 character BIC / SWIFT code.";
      return {
        company_name: text(fd, "company_name"),
        address: text(fd, "address"),
        tax_id: text(fd, "tax_id"),
        tax_pct: tax,
        bank_account_holder: text(fd, "bank_account_holder"),
        bank_iban: iban,
        bank_bic: bic,
        bank_name: text(fd, "bank_name"),
        bank_address: text(fd, "bank_address"),
      };
    }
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
      const discount = num(fd, "referral_discount_pct", { min: 0, max: 90 });
      if (typeof discount === "string") return discount;
      // Referral discount as a % or a fixed amount (entered in the admin currency, stored INR).
      const discountType = text(fd, "referral_discount_type") === "fixed" ? "fixed" : "percent";
      const fixed = num(fd, "referral_discount_fixed", { min: 0 });
      if (typeof fixed === "string") return fixed;
      const cookieDays = num(fd, "referral_cookie_days", { min: 1, max: 365, int: true });
      if (typeof cookieDays === "string") return cookieDays;
      // Recurring commission on renewals, and the "stay active" rule that keeps it coming.
      const recurring = num(fd, "recurring_commission_pct", { min: 0, max: 100 });
      if (typeof recurring === "string") return recurring;
      const inactiveDays = Number(text(fd, "inactive_after_days") || 0);
      if (![0, 30, 60, 90].includes(inactiveDays)) return "Choose 30, 60 or 90 days, or Off.";
      const minSale = num(fd, "inactive_min_sale", { min: 0 });
      if (typeof minSale === "string") return minSale;
      return {
        default_commission_pct: pct,
        override_pcts: overrides,
        referral_discount_pct: discount,
        referral_discount_type: discountType,
        referral_discount_fixed_inr: fromAdmin(fixed),
        referral_cookie_days: cookieDays,
        recurring_commission_pct: recurring,
        inactive_after_days: inactiveDays,
        inactive_min_sale_inr: fromAdmin(minSale),
      };
    }
  }
}

export async function savePlatformSettings(section: Section, _prev: AdminActionState, formData: FormData): Promise<AdminActionState> {
  const admin = await requireRole("admin");
  const parsed = parseSection(section, formData);
  if (typeof parsed === "string") return { error: parsed };

  const supabase = await createClient();
  const { data: row } = await supabase.from("platform_settings").select("settings").eq("id", true).maybeSingle();
  // Keeps keys saved outside PlatformSettings (e.g. follower_tiers, Admin → Influencer Tiers).
  const current = { ...((row?.settings ?? {}) as Record<string, unknown>), ...mergePlatformSettings(row?.settings) };
  // Credits is saved from more than one form, so keep the fields a form doesn't send.
  const next = { ...current, [section]: section === "credits" ? { ...current.credits, ...parsed } : section === "creator_refer" ? { ...current.creator_refer, ...parsed } : parsed };

  const { error } = await supabase
    .from("platform_settings")
    .upsert({ id: true, settings: next, updated_at: new Date().toISOString(), updated_by: admin.id });
  if (error) return { error: error.message };
  invalidatePlatformSettings();

  await logAdminAction(admin.id, `settings.${section}`, { entityType: "platform_settings", entityId: section, metadata: { before: current[section], after: parsed } });

  revalidatePath("/admin", "layout");
  revalidatePath("/brand", "layout");
  revalidatePath("/creator", "layout");
  revalidatePath("/agency", "layout");
  return { success: "Saved." };
}

// -----------------------------------------------------------------------
// Branding: logo + browser-tab icon uploads, tagline and accent colour.
// Files go to the public campaign-media bucket under platform/.
// -----------------------------------------------------------------------
const MAX_BRAND_FILE = 2 * 1024 * 1024;

async function uploadBrandFile(file: FormDataEntryValue | null, kind: "logo" | "favicon"): Promise<string | null | { error: string }> {
  if (!(file instanceof File) || file.size === 0) return null;
  if (!file.type.startsWith("image/")) return { error: `The ${kind} must be an image.` };
  if (file.size > MAX_BRAND_FILE) return { error: `The ${kind} must be under 2MB.` };
  const ext = (file.name.split(".").pop() || "png").toLowerCase().replace(/[^a-z0-9]/g, "");
  const path = `platform/${kind}-${Date.now()}.${ext}`;
  const storage = createAdminClient().storage.from("campaign-media");
  const { error } = await storage.upload(path, file, { contentType: file.type, upsert: true });
  if (error) return { error: `Couldn't upload the ${kind}: ${error.message}` };
  return storage.getPublicUrl(path).data.publicUrl;
}

export async function saveBranding(_prev: AdminActionState, formData: FormData): Promise<AdminActionState> {
  const admin = await requireRole("admin");
  const supabase = await createClient();
  const { data: row } = await supabase.from("platform_settings").select("settings").eq("id", true).maybeSingle();
  // Keeps keys saved outside PlatformSettings (e.g. follower_tiers, Admin → Influencer Tiers).
  const current = { ...((row?.settings ?? {}) as Record<string, unknown>), ...mergePlatformSettings(row?.settings) };

  const accent = text(formData, "accent_color");
  if (accent && !/^#[0-9a-f]{6}$/i.test(accent)) return { error: "Accent colour must be a hex value like #f3a33a." };

  const logo = await uploadBrandFile(formData.get("logo"), "logo");
  if (logo && typeof logo === "object") return logo;
  const favicon = await uploadBrandFile(formData.get("favicon"), "favicon");
  if (favicon && typeof favicon === "object") return favicon;

  const branding = {
    logo_url: formData.get("remove_logo") === "on" ? "" : (logo ?? current.branding.logo_url),
    favicon_url: formData.get("remove_favicon") === "on" ? "" : (favicon ?? current.branding.favicon_url),
    tagline: text(formData, "tagline").slice(0, 60),
    accent_color: bool(formData, "reset_accent") ? "" : accent,
  };
  const { error } = await supabase
    .from("platform_settings")
    .upsert({ id: true, settings: { ...current, branding }, updated_at: new Date().toISOString(), updated_by: admin.id });
  if (error) return { error: error.message };
  invalidatePlatformSettings();
  await logAdminAction(admin.id, "settings.branding", { entityType: "platform_settings", entityId: "branding", metadata: { before: current.branding, after: branding } });
  revalidatePath("/", "layout");
  return { success: "Branding saved." };
}
