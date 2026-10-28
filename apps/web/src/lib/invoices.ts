import { createAdminClient } from "@/lib/supabase/admin";
import { getPublicProfilesByIds } from "@/lib/collaboration-data";
import { commissionPctFor, getPlatformSettings, platformFeeFor } from "@/lib/platform-settings";

// Creator invoices: one per collaboration whose payout was released. Built
// from the collaboration, its agreement and the payout wallet entry — the
// same numbers releasePayout() used, so an invoice always matches the wallet.

const PAID_STAGES = ["completion", "rating", "payment"];

export interface Invoice {
  id: string;
  /** Human reference, e.g. BG-INV-1A2B3C4D. */
  number: string;
  collaborationId: string;
  issuedAt: string;
  brandName: string;
  brandId: string;
  title: string;
  deliverables: string | null;
  platform: string | null;
  /** All INR (stored currency). */
  gross: number;
  feePct: number;
  fee: number;
  net: number;
}

export function invoiceNumber(collaborationId: string): string {
  return `BG-INV-${collaborationId.replace(/-/g, "").slice(0, 8).toUpperCase()}`;
}

export async function getCreatorInvoices(creatorId: string): Promise<Invoice[]> {
  const admin = createAdminClient();
  const [{ data: collabs }, { data: payouts }, settings] = await Promise.all([
    admin
      .from("collaborations")
      .select("id, brand_id, amount, platform, stage, created_at, campaigns(title, campaign_type), agreements(amount, deliverables_text)")
      .eq("creator_id", creatorId)
      .in("stage", PAID_STAGES)
      .order("created_at", { ascending: false }),
    admin
      .from("wallet_transactions")
      .select("amount, created_at")
      .eq("profile_id", creatorId)
      .eq("type", "collaboration_payout")
      .order("created_at", { ascending: true }),
    getPlatformSettings(),
  ]);
  const rows = collabs ?? [];
  if (!rows.length) return [];
  const brands = await getPublicProfilesByIds(Array.from(new Set(rows.map((r) => r.brand_id))));
  const unusedPayouts = [...(payouts ?? [])];

  return rows.map((c) => {
    const campaign = c.campaigns as unknown as { title: string; campaign_type: string } | null;
    const agreement = (Array.isArray(c.agreements) ? c.agreements[0] : c.agreements) as { amount: number; deliverables_text: string | null } | null;
    const gross = Number(agreement?.amount ?? c.amount ?? 0);
    const feePct = commissionPctFor(settings, campaign?.campaign_type);
    const fee = platformFeeFor(gross, feePct);
    const net = Math.round((gross - fee) * 100) / 100;
    // The payout entry for this deal, paid after it began: the full amount (now) or, for older payouts, the amount less the fee.
    const idx = unusedPayouts.findIndex((p) => (Math.abs(Number(p.amount) - gross) < 0.01 || Math.abs(Number(p.amount) - net) < 0.01) && p.created_at >= c.created_at);
    const paid = idx >= 0 ? unusedPayouts.splice(idx, 1)[0] : null;
    const brand = brands.get(c.brand_id);
    return {
      id: c.id,
      number: invoiceNumber(c.id),
      collaborationId: c.id,
      issuedAt: paid?.created_at ?? c.created_at,
      brandName: brand?.business_name || brand?.full_name || "Brand",
      brandId: c.brand_id,
      title: campaign?.title ?? "Direct collaboration",
      deliverables: agreement?.deliverables_text ?? null,
      platform: c.platform,
      gross,
      feePct,
      fee,
      net,
    };
  });
}
