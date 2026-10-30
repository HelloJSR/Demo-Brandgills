import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";

// The brand fee (Admin → Pricing → Platform fees) is secured together with the
// money it is charged on, and only becomes BrandGills' once the work is done:
//  * paid campaign posted → budget + fee leave the wallet in one
//    campaign_escrow_lock row (its platform_fee is the fee part)
//  * a deal is funded     → its fee is held: brand_fee_hold (debit)
//  * the deal completes   → brand_fee_hold_release (credit) + brand_platform_fee
//                           (debit): the wallet doesn't move, the fee is now revenue
//  * cancelled before     → brand_fee_hold_refund (credit) gives it back
// Deals funded before this took the fee at once (brand_platform_fee) and are
// returned with brand_fee_refund, as before.

const FEE_TYPES = ["brand_fee_hold", "brand_fee_hold_release", "brand_fee_hold_refund", "brand_platform_fee", "brand_fee_refund"];

type FeeRow = { type: string; amount: number };
const total = (rows: FeeRow[], type: string) => rows.filter((r) => r.type === type).reduce((s, r) => s + Number(r.amount), 0);
const round2 = (n: number) => Math.round(n * 100) / 100;

async function feeRows(collaborationId: string, brandId: string): Promise<FeeRow[]> {
  const { data } = await createAdminClient().from("wallet_transactions").select("type, amount").eq("collaboration_id", collaborationId).eq("profile_id", brandId).in("type", FEE_TYPES);
  return (data ?? []) as FeeRow[];
}

/** The deal's brand fee that is still secured (neither paid to BrandGills nor returned). */
const heldOf = (rows: FeeRow[]) => round2(total(rows, "brand_fee_hold") - total(rows, "brand_fee_hold_release") - total(rows, "brand_fee_hold_refund"));

/**
 * The work is done: the deal's secured brand fee goes to BrandGills. The
 * wallet doesn't change — the fee left it when the funds were secured. Safe to
 * call twice. Returns the amount paid over.
 */
export async function settleBrandFee(collaborationId: string, brandId: string): Promise<number> {
  const held = heldOf(await feeRows(collaborationId, brandId));
  if (held <= 0) return 0;
  const admin = createAdminClient();
  const { error } = await admin.from("wallet_transactions").insert({
    profile_id: brandId,
    type: "brand_fee_hold_release",
    description: "Secured platform fee released — the work is complete",
    amount: held,
    direction: "credit",
    collaboration_id: collaborationId,
  });
  if (error) return 0;
  const { error: feeError } = await admin.from("wallet_transactions").insert({
    profile_id: brandId,
    type: "brand_platform_fee",
    description: "Platform fee paid to BrandGills — the work is complete",
    amount: held,
    direction: "debit",
    collaboration_id: collaborationId,
    platform_fee: held,
  });
  if (feeError) {
    // Put the fee back on hold so the wallet and the ledger still agree.
    await admin.from("wallet_transactions").insert({
      profile_id: brandId,
      type: "brand_fee_hold",
      description: "Platform fee secured again (paying it to BrandGills did not complete)",
      amount: held,
      direction: "debit",
      collaboration_id: collaborationId,
    });
    return 0;
  }
  return held;
}

/**
 * Gives a collaboration's brand fee back to the brand's wallet (a deal
 * cancelled before payout). Safe to call twice — only what is still
 * unreturned is refunded. Returns the amount returned.
 */
export async function refundBrandFee(collaborationId: string, brandId: string, note: string): Promise<number> {
  const rows = await feeRows(collaborationId, brandId);
  const admin = createAdminClient();
  let back = 0;

  const held = heldOf(rows);
  if (held > 0) {
    const { error } = await admin.from("wallet_transactions").insert({
      profile_id: brandId,
      type: "brand_fee_hold_refund",
      description: `Platform fee returned — ${note}`,
      amount: held,
      direction: "credit",
      collaboration_id: collaborationId,
    });
    if (!error) back += held;
  }

  // Deals funded before the fee was secured: it was taken at once.
  if (total(rows, "brand_fee_hold") === 0) {
    const legacy = round2(total(rows, "brand_platform_fee") - total(rows, "brand_fee_refund"));
    if (legacy > 0) {
      const { error } = await admin.from("wallet_transactions").insert({
        profile_id: brandId,
        type: "brand_fee_refund",
        description: `Platform fee returned — ${note}`,
        amount: legacy,
        direction: "credit",
        collaboration_id: collaborationId,
      });
      if (!error) back += legacy;
    }
  }
  return round2(back);
}
