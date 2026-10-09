import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { getPlatformSettings } from "@/lib/platform-settings";
import type { Profile } from "@brandgills/shared";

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

/** "Rahul Verma" → "Rahul V." — enough for the client to recognise their agent. */
function shortName(name: string | null): string {
  const parts = (name ?? "").trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "a BrandGills sales agent";
  return parts.length > 1 ? `${parts[0]} ${parts[parts.length - 1][0]}.` : parts[0];
}

/** The active sales member who owns this code, or null. */
export async function findReferrer(code: string): Promise<{ id: string; code: string; name: string } | null> {
  if (code.length < 4) return null;
  const { data } = await createAdminClient().from("profiles").select("id, full_name, referral_code, status").eq("referral_code", code).eq("account_type", "sales").maybeSingle();
  if (!data || data.status !== "active") return null;
  return { id: data.id, code: data.referral_code as string, name: shortName(data.full_name) };
}

export interface ReferralDiscount {
  pct: number;
  code: string;
  agent: string;
}

/**
 * The referral discount this account can still use: they joined with a
 * sales member's code, the admin has a discount set, and they haven't paid
 * for a membership yet. Null otherwise.
 */
export async function referralDiscountFor(profile: Pick<Profile, "id" | "referred_by" | "account_type">): Promise<ReferralDiscount | null> {
  if (!profile.referred_by || profile.account_type === "sales" || profile.account_type === "admin") return null;
  const settings = await getPlatformSettings();
  const pct = Math.max(0, Math.min(90, Number(settings.sales.referral_discount_pct) || 0));
  if (!pct) return null;

  const admin = createAdminClient();
  const [{ data: referrer }, { count }] = await Promise.all([
    admin.from("profiles").select("full_name, referral_code, account_type").eq("id", profile.referred_by).maybeSingle(),
    admin.from("membership_subscriptions").select("id", { count: "exact", head: true }).eq("profile_id", profile.id).gt("price_inr", 0),
  ]);
  if (!referrer || referrer.account_type !== "sales" || !referrer.referral_code) return null;
  if ((count ?? 0) > 0) return null;
  return { pct, code: referrer.referral_code, agent: shortName(referrer.full_name) };
}

/** Price after the referral discount, rounded to the rupee. */
export function discounted(priceInr: number, pct: number): number {
  return Math.max(0, Math.round(priceInr * (1 - pct / 100)));
}
