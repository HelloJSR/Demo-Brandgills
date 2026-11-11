import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { getPlatformSettings } from "@/lib/platform-settings";
import { recordSaleWithOverrides } from "@/lib/sales-commission";
import { salesActivityFor } from "@/lib/sales-activity";

// Recurring on-site sales (migration 0083): every month after a recurring sale,
// add a pending "recurring month N" row so the member earns the recurring
// commission % (Admin → Sales → Commission rules) on that month's payment.
//  - only while the first sale is approved / paid,
//  - only while the member is active (the "staying active" rule),
//  - and it stops for good once the admin rejects or cancels any month.
// Runs from the daily cron (app/api/cron/reminders); safe to run again.

const MAX_MONTHS = 60;

/** Whole months between two dates (calendar months, by day of month). */
function monthsBetween(from: Date, to: Date): number {
  let m = (to.getUTCFullYear() - from.getUTCFullYear()) * 12 + (to.getUTCMonth() - from.getUTCMonth());
  if (to.getUTCDate() < from.getUTCDate()) m -= 1;
  return Math.max(0, m);
}

export async function runRecurringSales(now = new Date()): Promise<{ created: number; skipped: number; error?: string }> {
  const admin = createAdminClient();
  const settings = await getPlatformSettings();
  const pct = Math.max(0, Number(settings.sales.recurring_commission_pct) || 0);
  if (!pct) return { created: 0, skipped: 0 };

  const { data: parents, error } = await admin
    .from("referral_sales")
    .select("id, sales_id, customer_id, customer_name, item_label, sale_amount, status, created_at")
    .eq("recurring", true)
    .is("recurring_parent_id", null)
    .eq("level", 0)
    .in("status", ["approved", "paid"])
    .limit(2000);
  // Before migration 0083 the columns don't exist: nothing to do.
  if (error) return { created: 0, skipped: 0, error: error.message };

  let created = 0;
  let skipped = 0;
  for (const p of parents ?? []) {
    const due = Math.min(MAX_MONTHS, monthsBetween(new Date(p.created_at), now));
    if (due < 1) continue;
    const { data: children } = await admin.from("referral_sales").select("recurring_month, status").eq("recurring_parent_id", p.id);
    if ((children ?? []).some((c) => c.status === "rejected" || c.status === "cancelled")) continue;
    const done = new Set((children ?? []).map((c) => Number(c.recurring_month)));
    const missing = Array.from({ length: due }, (_, i) => i + 1).filter((m) => !done.has(m));
    if (!missing.length) continue;
    if (!(await salesActivityFor(p.sales_id, settings)).active) {
      skipped += missing.length;
      continue;
    }
    for (const month of missing) {
      const label = String(p.item_label).replace(/ \(recurring month \d+\)$/, "");
      const res = await recordSaleWithOverrides({
        salesId: p.sales_id,
        customerId: p.customer_id,
        customerName: p.customer_name,
        source: "onsite",
        itemType: "onsite_service",
        itemLabel: `${label} (recurring month ${month + 1})`,
        saleAmount: Number(p.sale_amount),
        commissionPct: pct,
        note: `Recurring monthly · from sale ${String(p.id).slice(0, 8)} · approve once the client has paid this month; reject to end it`,
      });
      if (res.error || !res.saleId) {
        skipped++;
        continue;
      }
      await admin.from("referral_sales").update({ recurring_parent_id: p.id, recurring_month: month }).eq("id", res.saleId);
      created++;
    }
  }
  return { created, skipped };
}
