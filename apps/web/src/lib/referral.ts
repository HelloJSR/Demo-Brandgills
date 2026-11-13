import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { getPlatformSettings } from "@/lib/platform-settings";
import type { Profile } from "@brandgills/shared";
import { fmtCurrencyLocalized } from "@/lib/currency";

// Sales referral codes on signup, and the discount a referred client gets
// on their first paid membership (Admin → Sales → Commission rules).

/** Upper-case letters and digits only, as codes are stored. */
export function normalizeReferralCode(raw: unknown): string {
  return String(raw ?? "")
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .slice(0, 16);
}

/**
 * The ways a typed code can be stored: as typed ("MEGHA2026", older codes) or with the dash before the
 * last four characters that new codes carry ("MEGHAD9U8" → "MEGHA-D9U8").
 */
export function referralCodeVariants(raw: string): string[] {
  const code = normalizeReferralCode(raw);
  if (!code) return [];
  return code.length > 4 ? [code, `${code.slice(0, -4)}-${code.slice(-4)}`] : [code];
}

/** "Rahul Verma" → "Rahul V." — enough for the client to recognise their agent. */
function shortName(name: string | null): string {
  const parts = (name ?? "").trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "a BrandGills sales agent";
  return parts.length > 1 ? `${parts[0]} ${parts[parts.length - 1][0]}.` : parts[0];
}

/**
 * The active sales member who owns this code, or null. A code a member used before (kept in
 * metadata.previous_referral_codes when it was replaced) still finds them, so shared links keep working.
 */
export async function findReferrer(code: string): Promise<{ id: string; code: string; name: string; metadata: unknown } | null> {
  if (code.length < 4) return null;
  const admin = createAdminClient();
  const cols = "id, full_name, referral_code, status, metadata";
  let { data } = await admin.from("profiles").select(cols).in("referral_code", referralCodeVariants(code)).eq("account_type", "sales").limit(1).maybeSingle();
  if (!data) {
    ({ data } = await admin
      .from("profiles")
      .select(cols)
      .contains("metadata", { previous_referral_codes: [normalizeReferralCode(code)] })
      .eq("account_type", "sales")
      .limit(1)
      .maybeSingle());
  }
  if (!data || data.status !== "active") return null;
  return { id: data.id, code: data.referral_code as string, name: shortName(data.full_name), metadata: data.metadata };
}

export interface ReferralDiscount {
  kind: "percent" | "fixed";
  /** When kind is "percent". */
  pct: number;
  /** When kind is "fixed", INR. */
  fixedInr: number;
  code: string;
  agent: string;
}

type DiscountRule = Pick<ReferralDiscount, "kind" | "pct" | "fixedInr">;

/**
 * The discount a sales member's clients get: the member's own (set by the admin on the member,
 * profiles.metadata.referral_discount) or else the platform default from Commission rules.
 */
export function discountRuleFor(settings: Awaited<ReturnType<typeof getPlatformSettings>>, memberMetadata: unknown): DiscountRule {
  const own = (memberMetadata as { referral_discount?: { type?: string; value?: number } } | null)?.referral_discount;
  if (own && (own.type === "percent" || own.type === "fixed") && Number.isFinite(Number(own.value))) {
    return own.type === "percent"
      ? { kind: "percent", pct: Math.max(0, Math.min(90, Number(own.value))), fixedInr: 0 }
      : { kind: "fixed", pct: 0, fixedInr: Math.max(0, Number(own.value)) };
  }
  const s = settings.sales;
  return s.referral_discount_type === "fixed"
    ? { kind: "fixed", pct: 0, fixedInr: Math.max(0, Number(s.referral_discount_fixed_inr) || 0) }
    : { kind: "percent", pct: Math.max(0, Math.min(90, Number(s.referral_discount_pct) || 0)), fixedInr: 0 };
}

const hasDiscount = (d: DiscountRule) => (d.kind === "percent" ? d.pct > 0 : d.fixedInr > 0);

/** Price after the referral discount, never below zero. */
export function applyReferralDiscount(priceInr: number, d: DiscountRule): number {
  return d.kind === "percent" ? discounted(priceInr, d.pct) : Math.max(0, Math.round((priceInr - d.fixedInr) * 100) / 100);
}

/** "10%" or "AED 50.00", for "… off your first membership". */
export function referralDiscountText(d: DiscountRule, country: string | null | undefined): string {
  return d.kind === "percent" ? `${d.pct}%` : fmtCurrencyLocalized(d.fixedInr, country ?? null);
}

/**
 * The referral discount this account can still use: they joined with a
 * sales member's code, the admin has a discount set, and they haven't paid
 * for a membership yet. Null otherwise.
 */
export async function referralDiscountFor(profile: Pick<Profile, "id" | "referred_by" | "account_type">): Promise<ReferralDiscount | null> {
  if (!profile.referred_by || profile.account_type === "sales" || profile.account_type === "admin") return null;
  const settings = await getPlatformSettings();

  const admin = createAdminClient();
  const [{ data: referrer }, { count }] = await Promise.all([
    admin.from("profiles").select("full_name, referral_code, account_type, metadata").eq("id", profile.referred_by).maybeSingle(),
    admin.from("membership_subscriptions").select("id", { count: "exact", head: true }).eq("profile_id", profile.id).gt("price_inr", 0),
  ]);
  if (!referrer || referrer.account_type !== "sales" || !referrer.referral_code) return null;
  if ((count ?? 0) > 0) return null;
  const rule = discountRuleFor(settings, referrer.metadata);
  if (!hasDiscount(rule)) return null;
  return { ...rule, code: referrer.referral_code, agent: shortName(referrer.full_name) };
}

/** Price after the referral discount, rounded to the rupee. */
export function discounted(priceInr: number, pct: number): number {
  return Math.max(0, Math.round(priceInr * (1 - pct / 100)));
}
