import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Gives a collaboration's brand fee back to the brand's wallet (a deal
 * cancelled before payout). Safe to call twice — only what is still
 * unreturned is refunded. Returns the amount returned.
 */
export async function refundBrandFee(collaborationId: string, brandId: string, note: string): Promise<number> {
  const admin = createAdminClient();
  const { data: ledger } = await admin
    .from("wallet_transactions")
    .select("type, amount")
    .eq("collaboration_id", collaborationId)
    .eq("profile_id", brandId)
    .in("type", ["brand_platform_fee", "brand_fee_refund"]);
  const charged = (ledger ?? []).filter((t) => t.type === "brand_platform_fee").reduce((s, t) => s + Number(t.amount), 0);
  const returned = (ledger ?? []).filter((t) => t.type === "brand_fee_refund").reduce((s, t) => s + Number(t.amount), 0);
  const back = Math.round((charged - returned) * 100) / 100;
  if (back <= 0) return 0;
  const { error } = await admin.from("wallet_transactions").insert({
    profile_id: brandId,
    type: "brand_fee_refund",
    description: `Platform fee returned — ${note}`,
    amount: back,
    direction: "credit",
    collaboration_id: collaborationId,
  });
  return error ? 0 : back;
}
