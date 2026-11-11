import "server-only";
import type { createClient } from "@/lib/supabase/server";
import type { AgreementTemplate } from "@brandgills/shared";
import { getPlatformSettings } from "@/lib/platform-settings";
import { agreementLayoutFor } from "@/lib/agreement-template";

type Db = Awaited<ReturnType<typeof createClient>>;

/** The layout saved on the agreement when it was sent (migration 0084). Missing column = none saved. */
export async function savedAgreementLayout(supabase: Db, agreementId: string): Promise<unknown> {
  const { data, error } = await supabase.from("agreements").select("template").eq("id", agreementId).maybeSingle();
  if (error || !data) return null;
  return (data as { template?: unknown }).template ?? null;
}

/** The layout one agreement is shown and sent with (see agreementLayoutFor). */
export async function loadAgreementLayout(
  supabase: Db,
  a: { id: string; signed_brand_at: string | null; signed_creator_at: string | null },
  c: { campaign_id: string | null; campaignType: string | null | undefined },
): Promise<AgreementTemplate> {
  const [saved, settings] = await Promise.all([savedAgreementLayout(supabase, a.id), getPlatformSettings()]);
  return agreementLayoutFor(settings, { saved, campaignType: c.campaignType, direct: !c.campaign_id, fullySigned: !!(a.signed_brand_at && a.signed_creator_at) });
}
