import { cache } from "react";
import { createAdminClient } from "@/lib/supabase/admin";
import { mergePlatformSettings, type CampaignBriefType, type CreditPackage, type PlatformSettings, type Profile } from "@brandgills/shared";
import { planAudienceOf } from "@/lib/plan-audience";

// Admin-configured platform settings (Admin → Credits & Commission /
// Settings). Read through the service-role client so it works the same from
// any server context (brand/creator actions, cron, public pages), and
// cached per request so the several actions/components that need it in one
// render share a single query.
//
// On top of that, the row is kept in this server process for a short time:
// it only changes when an admin saves settings (which calls
// invalidatePlatformSettings()), and every page reads it — so most page
// loads skip the database round-trip entirely. Another server instance sees
// an admin change within SETTINGS_TTL_MS at most.
const SETTINGS_TTL_MS = 30_000;
let memo: { at: number; value: Promise<PlatformSettings> } | null = null;

export function invalidatePlatformSettings() {
  memo = null;
}

export const getPlatformSettings = cache(async (): Promise<PlatformSettings> => {
  const now = Date.now();
  if (memo && now - memo.at < SETTINGS_TTL_MS) return memo.value;
  const value = (async () => {
    const { data, error } = await createAdminClient().from("platform_settings").select("settings").eq("id", true).maybeSingle();
    if (error) throw error;
    return mergePlatformSettings(data?.settings);
  })();
  memo = { at: now, value };
  // A failed read isn't cached — the next request tries again.
  value.catch(() => {
    if (memo?.value === value) memo = null;
  });
  return value.catch(() => mergePlatformSettings(null));
});

/** Creator fee %: taken from every withdrawal a creator makes. The same for every campaign type. */
export function commissionPctFor(settings: PlatformSettings, _campaignType?: CampaignBriefType | string | null): number {
  return Math.max(0, Math.min(100, Number(settings.commission.default_pct) || 0));
}

/**
 * Brand fee %: what the brand pays on top of the agreed amount when it secures
 * the funds. An agency pays the agency fee instead, when the admin has set one.
 */
export function brandFeePctFor(settings: PlatformSettings, payer?: Pick<Profile, "account_type" | "metadata"> | null): number {
  const agencyPct = settings.commission.agency_pct;
  const pct = payer && planAudienceOf(payer) === "agency" && agencyPct !== null && agencyPct !== undefined && Number.isFinite(Number(agencyPct)) ? Number(agencyPct) : Number(settings.commission.brand_pct);
  return Math.max(0, Math.min(100, pct || 0));
}

/** Commission % that applies to one collaboration (via its campaign's type). */
export async function getCommissionPctForCollaboration(collaborationId: string): Promise<number> {
  const [settings, { data }] = await Promise.all([
    getPlatformSettings(),
    createAdminClient().from("collaborations").select("campaigns(campaign_type)").eq("id", collaborationId).maybeSingle(),
  ]);
  const campaignType = (data?.campaigns as unknown as { campaign_type: string } | null)?.campaign_type;
  return commissionPctFor(settings, campaignType);
}

/** Fee taken from a sales-team payout: the % part plus the flat part, never more than the amount itself. */
export function salesPayoutFeeFor(settings: PlatformSettings, amount: number): number {
  const { sales_fee_pct: pct, sales_fee_flat_inr: flat } = settings.payouts;
  const fee = Math.round(amount * ((pct || 0) / 100) * 100) / 100 + (flat || 0);
  return Math.min(amount, Math.round(fee * 100) / 100);
}

/**
 * Fee taken from a creator's withdrawal: the creator fee % (Admin → Pricing →
 * Platform fees). It is the creator's only platform fee — payouts reach the
 * wallet in full — and never more than the amount itself.
 */
export function withdrawalFeeFor(settings: PlatformSettings, amount: number): number {
  return Math.min(amount, platformFeeFor(amount, commissionPctFor(settings)));
}

export function platformFeeFor(amount: number, pct: number): number {
  return Math.round(amount * (pct / 100) * 100) / 100;
}

interface CreditPackageRow {
  id: string;
  label: string;
  credits: number;
  price_inr: number;
  tag: CreditPackage["tag"] | null;
  audience?: CreditPackage["audience"] | null;
  /** Regular price when the pack is on offer (migration 0110). */
  list_price_inr?: number | null;
}

/** A credit pack; listInr is the regular price shown struck through when it is on offer. */
export type CreditPack = CreditPackage & { listInr?: number };

/** Active credit packages, in the admin's display order. */
export const getCreditPackages = cache(async (): Promise<CreditPack[]> => {
  const { data } = await createAdminClient()
    .from("credit_packages")
    // "*": the audience column only exists once migration 0072 has been run.
    .select("*")
    .eq("active", true)
    .order("sort_order", { ascending: true });
  return ((data ?? []) as CreditPackageRow[]).map((p) => ({
    id: p.id,
    label: p.label,
    credits: p.credits,
    priceInr: Number(p.price_inr),
    ...(Number(p.list_price_inr) > Number(p.price_inr) ? { listInr: Number(p.list_price_inr) } : {}),
    tag: p.tag ?? undefined,
    audience: p.audience ?? "all",
  }));
});
