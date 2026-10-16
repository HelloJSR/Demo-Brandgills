import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { getPlatformSettings, salesPayoutFeeFor } from "@/lib/platform-settings";

export interface SalesPayoutRequestRow {
  id: string;
  amount: number;
  platform_fee: number;
  net_amount: number;
  status: "pending" | "paid" | "rejected";
  admin_note: string | null;
  requested_at: string;
  processed_at: string | null;
}

export interface SalesPayoutOverview {
  /** Approved commissions not yet in a request (INR). */
  available: number;
  /** In a request the admin hasn't paid yet (INR). */
  inRequest: number;
  fee: number;
  net: number;
  minimum: number;
  requests: SalesPayoutRequestRow[];
  /** False until migration 0070 has run. */
  ready: boolean;
}

export async function getSalesPayoutOverview(salesId: string): Promise<SalesPayoutOverview> {
  const admin = createAdminClient();
  const settings = await getPlatformSettings();
  const [approved, requests] = await Promise.all([
    admin.from("referral_sales").select("commission_amount, payout_request_id").eq("sales_id", salesId).eq("status", "approved"),
    admin.from("sales_payout_requests").select("id, amount, platform_fee, net_amount, status, admin_note, requested_at, processed_at").eq("sales_id", salesId).order("requested_at", { ascending: false }).limit(50),
  ]);
  const ready = !requests.error && !approved.error;
  const rows = (ready ? approved.data : []) as unknown as { commission_amount: number; payout_request_id: string | null }[];
  const available = rows.filter((r) => !r.payout_request_id).reduce((s, r) => s + Number(r.commission_amount), 0);
  const inRequest = rows.filter((r) => r.payout_request_id).reduce((s, r) => s + Number(r.commission_amount), 0);
  const fee = salesPayoutFeeFor(settings, available);
  return {
    available: Math.round(available * 100) / 100,
    inRequest: Math.round(inRequest * 100) / 100,
    fee,
    net: Math.round((available - fee) * 100) / 100,
    minimum: Number(settings.payouts.sales_min_payout_inr ?? 0),
    requests: ready ? ((requests.data ?? []) as unknown as SalesPayoutRequestRow[]) : [],
    ready,
  };
}
