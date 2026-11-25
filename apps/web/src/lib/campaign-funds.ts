import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";

// A paid campaign secures its budget (and platform fee) when it is posted
// (wallet_transactions "campaign_escrow_lock", linked by campaign_id from
// migration 0061). Collaborations then move their part out of it. When the
// campaign is closed or deleted, whatever was never used goes back to the
// brand's wallet as one "campaign_escrow_refund" row.

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Secured money of this campaign that no collaboration has used yet. */
export async function unusedCampaignFunds(campaignId: string, brandId: string): Promise<number> {
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("wallet_transactions")
    .select("type, amount")
    .eq("campaign_id", campaignId)
    .eq("profile_id", brandId)
    .in("type", ["campaign_escrow_lock", "campaign_escrow_release", "campaign_escrow_release_undo", "campaign_fee_release", "campaign_fee_release_undo", "campaign_escrow_refund"]);
  if (error || !data) return 0;
  const sum = (t: string) => data.filter((r) => r.type === t).reduce((s, r) => s + Number(r.amount), 0);
  const used = sum("campaign_escrow_release") - sum("campaign_escrow_release_undo") + sum("campaign_fee_release") - sum("campaign_fee_release_undo") + sum("campaign_escrow_refund");
  return round2(Math.max(0, sum("campaign_escrow_lock") - used));
}

/** Returns the unused secured money to the brand's wallet. Returns the amount returned (0 if none). */
export async function refundUnusedCampaignFunds(campaignId: string, brandId: string, title: string, why: "closed" | "deleted"): Promise<{ amount: number } | { error: string }> {
  const amount = await unusedCampaignFunds(campaignId, brandId);
  if (amount <= 0) return { amount: 0 };
  const { error } = await createAdminClient()
    .from("wallet_transactions")
    .insert({
      profile_id: brandId,
      campaign_id: campaignId,
      type: "campaign_escrow_refund",
      description: `Unused funds returned: campaign "${title}" was ${why}`,
      amount,
      direction: "credit",
    });
  if (error) return { error: error.message };
  return { amount };
}
