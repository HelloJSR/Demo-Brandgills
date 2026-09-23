import { cache } from "react";
import { createAdminClient } from "@/lib/supabase/admin";
import { mergePlatformSettings, type CampaignBriefType, type CreditPackage, type PlatformSettings } from "@brandgills/shared";

// Admin-configured platform settings (Admin → Credits & Commission /
// Settings). Read through the service-role client so it works the same from
// any server context (brand/creator actions, cron, public pages), and
// cached per request so the several actions/components that need it in one
// render share a single query.
export const getPlatformSettings = cache(async (): Promise<PlatformSettings> => {
  const { data } = await createAdminClient().from("platform_settings").select("settings").eq("id", true).maybeSingle();
  return mergePlatformSettings(data?.settings);
});

/** Commission % for a collaboration, honouring per-campaign-type overrides. */
export function commissionPctFor(settings: PlatformSettings, campaignType: CampaignBriefType | string | null | undefined): number {
  const override = campaignType ? settings.commission.by_campaign_type[campaignType as CampaignBriefType] : undefined;
  return typeof override === "number" ? override : settings.commission.default_pct;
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

export function platformFeeFor(amount: number, pct: number): number {
  return Math.round(amount * (pct / 100) * 100) / 100;
}

interface CreditPackageRow {
  id: string;
  label: string;
  credits: number;
  price_inr: number;
  tag: CreditPackage["tag"] | null;
}

/** Active credit packages, in the admin's display order. */
export const getCreditPackages = cache(async (): Promise<CreditPackage[]> => {
  const { data } = await createAdminClient()
    .from("credit_packages")
    .select("id, label, credits, price_inr, tag")
    .eq("active", true)
    .order("sort_order", { ascending: true });
  return ((data ?? []) as CreditPackageRow[]).map((p) => ({
    id: p.id,
    label: p.label,
    credits: p.credits,
    priceInr: Number(p.price_inr),
    tag: p.tag ?? undefined,
  }));
});
