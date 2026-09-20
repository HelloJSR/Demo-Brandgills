import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getPublicProfilesByIds } from "@/lib/collaboration-data";
import type { CollabStage } from "@brandgills/shared";

export type PaymentStatus = "Pending" | "Escrow Funded" | "Released" | "Cancelled";

export interface PaymentRow {
  collaborationId: string;
  creatorId: string;
  creatorName: string;
  campaignTitle: string | null;
  amount: number;
  stage: CollabStage;
  paymentStatus: PaymentStatus;
  escrowFundedAt: string | null;
  releasedAt: string | null;
  releasedAmount: number | null;
}

const CANCELLED_STAGES = new Set(["declined", "cancelled"]);

/** Per-collaboration payment view for the brand's Payments page — distinct
    from the flat Wallet ledger, this groups the escrow-hold + payout
    transactions (linked via wallet_transactions.collaboration_id) under the
    collaboration they belong to, matching the LLD's "agreed amount, payment
    status and transaction history per collaboration" requirement. */
export async function getBrandPayments(brandId: string): Promise<PaymentRow[]> {
  const supabase = await createClient();

  const { data: collabs } = await supabase
    .from("collaborations")
    .select("id, creator_id, campaign_id, amount, stage, created_at")
    .eq("brand_id", brandId)
    .order("created_at", { ascending: false });
  const rows = collabs ?? [];
  if (!rows.length) return [];

  const collabIds = rows.map((c) => c.id);
  // The payout leg of a collaboration is credited to the CREATOR's
  // profile_id, which the brand's own RLS session can't read (wallet_
  // transactions is owner-only) — the brand is only ever looking at
  // transactions tied to collaborations it already owns above, so reading
  // them via the service-role client here is scoped and safe.
  const admin = createAdminClient();
  const [creatorById, campaignsResult, { data: txRows }] = await Promise.all([
    getPublicProfilesByIds(Array.from(new Set(rows.map((c) => c.creator_id)))),
    (async () => {
      const campaignIds = rows.map((c) => c.campaign_id).filter((id): id is string => !!id);
      if (!campaignIds.length) return { data: [] as { id: string; title: string }[] };
      return supabase.from("campaigns").select("id, title").in("id", campaignIds);
    })(),
    admin
      .from("wallet_transactions")
      .select("collaboration_id, type, amount, direction, created_at")
      .in("collaboration_id", collabIds)
      .order("created_at", { ascending: true }),
  ]);
  const campaignTitleById = new Map((campaignsResult.data ?? []).map((c) => [c.id, c.title]));

  const txByCollab = new Map<string, { type: string; amount: number; created_at: string }[]>();
  for (const t of txRows ?? []) {
    if (!t.collaboration_id) continue;
    const arr = txByCollab.get(t.collaboration_id) ?? [];
    arr.push(t);
    txByCollab.set(t.collaboration_id, arr);
  }

  return rows.map((c) => {
    const creator = creatorById.get(c.creator_id);
    const txs = txByCollab.get(c.id) ?? [];
    const escrowTx = txs.find((t) => t.type === "escrow_hold");
    const payoutTx = txs.find((t) => t.type === "collaboration_payout");

    let paymentStatus: PaymentStatus = "Pending";
    if (CANCELLED_STAGES.has(c.stage)) paymentStatus = "Cancelled";
    else if (payoutTx) paymentStatus = "Released";
    else if (escrowTx) paymentStatus = "Escrow Funded";

    return {
      collaborationId: c.id,
      creatorId: c.creator_id,
      creatorName: creator?.full_name || creator?.username || "Creator",
      campaignTitle: c.campaign_id ? campaignTitleById.get(c.campaign_id) ?? null : null,
      amount: Number(c.amount ?? 0),
      stage: c.stage as CollabStage,
      paymentStatus,
      escrowFundedAt: escrowTx?.created_at ?? null,
      releasedAt: payoutTx?.created_at ?? null,
      releasedAmount: payoutTx ? Number(payoutTx.amount) : null,
    };
  });
}
