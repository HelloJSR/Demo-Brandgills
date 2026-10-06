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
  status: "Paid" | "Completed" | "Refunded";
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
  escrow_refund: { kind: "refund", title: "Secured funds refund" },
  refund: { kind: "refund", title: "Refund" },
  admin_grant: { kind: "other", title: "Adjustment by BrandGills" },
  admin_deduction: { kind: "other", title: "Adjustment by BrandGills" },
};

const titleCase = (s: string) => s.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());

export async function getBillingOverview(profileId: string): Promise<BillingOverview> {
  const admin = createAdminClient();
  const [wallet, credits, memberships] = await Promise.all([
    admin.from("wallet_transactions").select("*").eq("profile_id", profileId).order("created_at", { ascending: false }).limit(500),
    admin.from("credit_transactions").select("*").eq("profile_id", profileId).eq("type", "credit_purchase").order("created_at", { ascending: false }).limit(200),
    admin.from("membership_subscriptions").select("*").eq("profile_id", profileId).order("created_at", { ascending: false }).limit(100),
  ]);

  const rows: BillingRow[] = [];

  for (const w of (wallet.data ?? []) as { id: string; type: string; description: string; amount: number; direction: string; created_at: string; platform_fee?: number | null }[]) {
    const meta = WALLET_KIND[w.type] ?? { kind: "other" as BillingKind, title: titleCase(w.type) };
    const amount = Number(w.amount) || 0;
    const fee = w.platform_fee != null ? Number(w.platform_fee) : null;
    rows.push({
      id: `w-${w.id}`,
      date: w.created_at,
      kind: meta.kind,
      title: meta.title,
      description: w.description,
      amountInr: w.direction === "credit" ? amount : -amount,
      feeInr: fee && fee > 0 ? fee : null,
      // The commission BrandGills keeps on a payout is a platform invoice.
      invoice: w.type === "collaboration_payout" && fee && fee > 0 ? invoiceNo("commission", w.id, w.created_at) : null,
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
      status: "Paid",
    });
  }

  const subs = (memberships.data ?? []) as { id: string; plan_name: string; price_inr: number; created_at: string; starts_at?: string; expires_at: string; source?: string }[];
  for (const m of subs) {
    const price = Number(m.price_inr) || 0;
    rows.push({
      id: `m-${m.id}`,
      date: m.created_at,
      kind: "membership",
      title: `${m.plan_name} membership`,
      description: `Valid until ${new Date(m.expires_at).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}${m.source === "admin" ? " · granted by BrandGills" : ""}`,
      amountInr: -price,
      feeInr: null,
      invoice: price > 0 ? invoiceNo("membership", m.id, m.created_at) : null,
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
