import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { invoiceNo } from "@/lib/admin/invoices";

// Billing (Creator + Brand): one history of every money movement on the
// account — memberships, credit packs, wallet / escrow, payouts, withdrawals,
// refunds — plus the current plan. Built from the existing ledgers (no new
// table). Always scoped to the signed-in user's own profile id.

export type BillingKind = "membership" | "credits" | "wallet" | "escrow" | "payout" | "withdrawal" | "refund" | "other";

export interface BillingRow {
  id: string;
  date: string;
  kind: BillingKind;
  title: string;
  description: string;
  /** INR (stored currency). Positive = money in to you, negative = money out. */
  amountInr: number;
  /** BrandGills fee taken on this row (payouts), INR. */
  feeInr: number | null;
  /** Platform invoice number, when BrandGills charged / invoiced this. */
  invoice: string | null;
  /** The document that opens from this row: a tax invoice (plans, credit packs) or a receipt (wallet movements). */
  doc: { type: "invoice" | "receipt"; number: string } | null;
  status: "Paid" | "Completed" | "Refunded";
  /** Memberships: the plan's price and what came off it (coupon, upgrade credit), INR; the total paid is |amountInr|. */
  breakdown?: { priceInr: number; discounts: { label: string; amountInr: number }[] };
}

export interface BillingOverview {
  rows: BillingRow[];
  plan: { name: string; expiresAt: string | null; priceInr: number | null; startedAt: string | null } | null;
  totals: { paidInr: number; receivedInr: number; feesInr: number; invoices: number };
}

const WALLET_KIND: Record<string, { kind: BillingKind; title: string }> = {
  collaboration_payout: { kind: "payout", title: "Collaboration payout" },
  withdrawal: { kind: "withdrawal", title: "Withdrawal" },
  withdrawal_reversal: { kind: "refund", title: "Withdrawal reversed" },
  escrow_deposit: { kind: "wallet", title: "Wallet top-up" },
  escrow_hold: { kind: "escrow", title: "Funds secured" },
  campaign_escrow_lock: { kind: "escrow", title: "Campaign funds secured" },
  campaign_escrow_refund: { kind: "refund", title: "Unused campaign funds returned" },
  brand_platform_fee: { kind: "escrow", title: "Platform fee" },
  brand_fee_refund: { kind: "refund", title: "Platform fee refund" },
  brand_fee_hold: { kind: "escrow", title: "Platform fee secured" },
  brand_fee_hold_refund: { kind: "refund", title: "Platform fee refund" },
  escrow_refund: { kind: "refund", title: "Secured funds refund" },
  refund: { kind: "refund", title: "Refund" },
  admin_grant: { kind: "other", title: "Adjustment by BrandGills" },
  admin_deduction: { kind: "other", title: "Adjustment by BrandGills" },
};

/** Receipt number for a wallet movement — stable, derived from the ledger row. */
export function receiptNo(id: string, date: string): string {
  const d = new Date(date);
  return `BG-RC-${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}-${id.replace(/-/g, "").slice(0, 6).toUpperCase()}`;
}

const titleCase = (s: string) => s.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());

export async function getBillingOverview(profileId: string): Promise<BillingOverview> {
  const admin = createAdminClient();
  const [wallet, credits, memberships] = await Promise.all([
    admin.from("wallet_transactions").select("*").eq("profile_id", profileId).order("created_at", { ascending: false }).limit(500),
    admin.from("credit_transactions").select("*").eq("profile_id", profileId).eq("type", "credit_purchase").order("created_at", { ascending: false }).limit(200),
    admin.from("membership_subscriptions").select("*").eq("profile_id", profileId).order("created_at", { ascending: false }).limit(100),
  ]);
  // Coupons used on memberships, matched to the purchase by plan and time (for the invoice's price lines).
  const { data: redemptions } = await admin
    .from("membership_coupon_redemptions")
    .select("plan_name, original_inr, discount_inr, created_at, membership_coupons(code)")
    .eq("profile_id", profileId)
    .limit(200);
  type Redemption = { plan_name: string | null; original_inr: number; discount_inr: number; created_at: string; membership_coupons: { code: string } | { code: string }[] | null };
  const couponFor = (planName: string, at: string) =>
    ((redemptions ?? []) as Redemption[]).find((r) => r.plan_name === planName && Math.abs(new Date(r.created_at).getTime() - new Date(at).getTime()) < 15 * 60_000);

  const rows: BillingRow[] = [];

  const walletRows = (wallet.data ?? []) as { id: string; type: string; description: string; amount: number; direction: string; created_at: string; platform_fee?: number | null; collaboration_id?: string | null }[];
  // A collaboration paid from the campaign's already-secured budget has a release (credit) next to its hold (debit): wallet unchanged.
  const releasedFor = new Map<string, number>();
  for (const w of walletRows) if (w.type === "campaign_escrow_release" && w.collaboration_id) releasedFor.set(w.collaboration_id, (releasedFor.get(w.collaboration_id) ?? 0) + Number(w.amount));
  // Same for the fee: moved from the campaign's secured amount (campaign_fee_release), and paid
  // over at completion from what was already secured (brand_fee_hold_release) — wallet unchanged.
  const feeMovedFor = new Map<string, number>();
  const feeSettledFor = new Map<string, number>();
  for (const w of walletRows) {
    if (!w.collaboration_id) continue;
    if (w.type === "campaign_fee_release") feeMovedFor.set(w.collaboration_id, (feeMovedFor.get(w.collaboration_id) ?? 0) + Number(w.amount));
    if (w.type === "brand_fee_hold_release") feeSettledFor.set(w.collaboration_id, (feeSettledFor.get(w.collaboration_id) ?? 0) + Number(w.amount));
  }
  const HIDDEN = new Set(["campaign_escrow_release", "campaign_fee_release", "brand_fee_hold_release"]);

  for (const w of walletRows) {
    if (HIDDEN.has(w.type)) continue;
    const fromCampaign = !w.collaboration_id
      ? 0
      : w.type === "escrow_hold"
        ? Math.min(Number(w.amount), releasedFor.get(w.collaboration_id) ?? 0)
        : w.type === "brand_fee_hold"
          ? Math.min(Number(w.amount), feeMovedFor.get(w.collaboration_id) ?? 0)
          : w.type === "brand_platform_fee"
            ? Math.min(Number(w.amount), feeSettledFor.get(w.collaboration_id) ?? 0)
            : 0;
    const meta = WALLET_KIND[w.type] ?? { kind: "other" as BillingKind, title: titleCase(w.type) };
    const amount = Number(w.amount) || 0;
    const fee = w.platform_fee != null ? Number(w.platform_fee) : null;
    rows.push({
      id: `w-${w.id}`,
      date: w.created_at,
      kind: meta.kind,
      title: meta.title,
      description: fromCampaign > 0 ? `${w.description} — already secured with the campaign, so ${fromCampaign >= amount ? "nothing" : "only the remainder"} was taken from your wallet` : w.description,
      amountInr: w.direction === "credit" ? amount : -(amount - fromCampaign),
      feeInr: fee && fee > 0 ? fee : null,
      // The commission BrandGills keeps on a payout is a platform invoice.
      invoice: w.type === "collaboration_payout" && fee && fee > 0 ? invoiceNo("commission", w.id, w.created_at) : null,
      doc: { type: "receipt", number: receiptNo(w.id, w.created_at) },
      status: meta.kind === "refund" ? "Refunded" : "Completed",
    });
  }

  for (const c of (credits.data ?? []) as { id: string; description: string; amount: number; created_at: string; price_inr?: number | null }[]) {
    const price = Number(c.price_inr ?? 0);
    rows.push({
      id: `c-${c.id}`,
      date: c.created_at,
      kind: "credits",
      title: "Credit pack",
      description: `${c.description}${c.amount ? ` · ${c.amount} credits` : ""}`,
      amountInr: -price,
      feeInr: null,
      invoice: price > 0 ? invoiceNo("credits", c.id, c.created_at) : null,
      doc: price > 0 ? { type: "invoice", number: invoiceNo("credits", c.id, c.created_at) } : null,
      status: "Paid",
    });
  }

  const subs = (memberships.data ?? []) as { id: string; plan_name: string; price_inr: number; created_at: string; starts_at?: string; expires_at: string; source?: string; upgrade_credit_inr?: number | null }[];
  for (const m of subs) {
    const price = Number(m.price_inr) || 0;
    const coupon = couponFor(m.plan_name, m.created_at);
    const credit = Math.max(0, Number(m.upgrade_credit_inr) || 0);
    const discounts: { label: string; amountInr: number }[] = [];
    if (coupon && Number(coupon.discount_inr) > 0) {
      const code = Array.isArray(coupon.membership_coupons) ? coupon.membership_coupons[0]?.code : coupon.membership_coupons?.code;
      discounts.push({ label: `Coupon${code ? ` ${code}` : ""}`, amountInr: Number(coupon.discount_inr) });
    }
    if (credit > 0) discounts.push({ label: "Upgrade credit (unused part of your previous plan)", amountInr: credit });
    rows.push({
      ...(discounts.length ? { breakdown: { priceInr: price + discounts.reduce((n, d) => n + d.amountInr, 0), discounts } } : {}),
      id: `m-${m.id}`,
      date: m.created_at,
      kind: "membership",
      title: `${m.plan_name} membership`,
      description: `Valid until ${new Date(m.expires_at).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}${m.source === "admin" ? " · granted by BrandGills" : ""}`,
      amountInr: -price,
      feeInr: null,
      invoice: price > 0 ? invoiceNo("membership", m.id, m.created_at) : null,
      doc: price > 0 ? { type: "invoice", number: invoiceNo("membership", m.id, m.created_at) } : null,
      status: "Paid",
    });
  }

  rows.sort((a, b) => (a.date < b.date ? 1 : -1));

  const current = subs.find((m) => new Date(m.expires_at).getTime() > Date.now()) ?? null;
  const plan = current ? { name: current.plan_name, expiresAt: current.expires_at, priceInr: Number(current.price_inr) || 0, startedAt: current.starts_at ?? current.created_at } : null;

  const paidInr = rows.filter((r) => r.kind === "membership" || r.kind === "credits").reduce((n, r) => n + Math.abs(r.amountInr), 0);
  const receivedInr = rows.filter((r) => r.kind === "payout").reduce((n, r) => n + Math.max(0, r.amountInr), 0);
  const feesInr = rows.reduce((n, r) => n + (r.feeInr ?? 0), 0);
  const invoices = rows.filter((r) => r.invoice).length;

  return { rows, plan, totals: { paidInr, receivedInr, feesInr, invoices } };
}
