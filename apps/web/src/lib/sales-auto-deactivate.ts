import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { REPEAT_SALE_MARKERS } from "@/lib/sales-activity";

// Admin → Sales → add / edit member → "Account status": the admin can pick a
// number of days per member. If that member makes no new direct sale in that
// time, their account is deactivated on its own (they can't sign in until the
// admin activates them again). The clock starts when the account was created,
// when the admin last activated it or changed the days, and again with every
// new direct sale. Renewals and recurring months don't count as a new sale.

export const AUTO_DEACTIVATE_CHOICES = [0, 15, 30, 45, 60, 90] as const;

const DAY = 86_400_000;

type Meta = { auto_deactivate_days?: number; active_since?: string } & Record<string, unknown>;

/** The member's own "deactivate after N days without a sale" (0 = never). */
export function autoDeactivateDaysOf(metadata: unknown): number {
  const n = Number((metadata as Meta | null)?.auto_deactivate_days) || 0;
  return (AUTO_DEACTIVATE_CHOICES as readonly number[]).includes(n) ? n : 0;
}

const isRepeat = (label: string | null) => REPEAT_SALE_MARKERS.some((m) => (label ?? "").includes(m));
const later = (a: string | null | undefined, b: string | null | undefined) => (!a ? b ?? null : !b ? a : a > b ? a : b);

export interface AutoDeactivateInfo {
  days: number;
  /** When the account switches off if no new sale comes in (ISO), or null when the rule is off. */
  deadline: string | null;
  lastSaleAt: string | null;
}

interface Row {
  id: string;
  created_at: string;
  status: string | null;
  metadata: unknown;
}

async function lastSales(ids: string[], since: string): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  if (!ids.length) return out;
  const admin = createAdminClient();
  const { data } = await admin
    .from("referral_sales")
    .select("sales_id, item_label, created_at, status")
    .in("sales_id", ids)
    .eq("level", 0)
    .gte("created_at", since)
    .order("created_at", { ascending: false })
    .limit(5000);
  for (const s of data ?? []) {
    if (["rejected", "cancelled"].includes(String(s.status)) || isRepeat(s.item_label)) continue;
    if (!out.has(s.sales_id)) out.set(s.sales_id, s.created_at);
  }
  return out;
}

function deadlineOf(row: Row, lastSaleAt: string | null): string | null {
  const days = autoDeactivateDaysOf(row.metadata);
  if (!days) return null;
  const start = later(later(row.created_at, (row.metadata as Meta | null)?.active_since), lastSaleAt)!;
  return new Date(new Date(start).getTime() + days * DAY).toISOString();
}

/** For the edit page: the member's rule and when it would switch them off. */
export async function autoDeactivateInfo(member: Row): Promise<AutoDeactivateInfo> {
  const days = autoDeactivateDaysOf(member.metadata);
  if (!days) return { days: 0, deadline: null, lastSaleAt: null };
  const since = new Date(Date.now() - 400 * DAY).toISOString();
  const lastSaleAt = (await lastSales([member.id], since)).get(member.id) ?? null;
  return { days, deadline: deadlineOf(member, lastSaleAt), lastSaleAt };
}

/**
 * Deactivates every active sales member (or just `onlyId`) whose days ran out
 * without a new direct sale. Safe to call often: runs in the daily cron, when
 * the admin opens the Sales Team page and when a member opens their portal.
 * Returns the ids that were switched off.
 */
export async function runSalesAutoDeactivate(onlyId?: string): Promise<string[]> {
  const admin = createAdminClient();
  let q = admin.from("profiles").select("id, created_at, status, metadata").eq("account_type", "sales").eq("status", "active");
  if (onlyId) q = q.eq("id", onlyId);
  const { data } = await q.limit(2000);
  const rows = ((data ?? []) as Row[]).filter((r) => autoDeactivateDaysOf(r.metadata) > 0);
  if (!rows.length) return [];

  const since = new Date(Date.now() - 100 * DAY).toISOString();
  const last = await lastSales(rows.map((r) => r.id), since);
  const now = new Date().toISOString();
  const off: string[] = [];
  for (const r of rows) {
    const deadline = deadlineOf(r, last.get(r.id) ?? null);
    if (!deadline || deadline > now) continue;
    const days = autoDeactivateDaysOf(r.metadata);
    const { error } = await admin
      .from("profiles")
      .update({
        status: "deactivated",
        status_reason: `No new sale in ${days} days (switched off automatically)`,
        metadata: { ...((r.metadata as Meta | null) ?? {}), auto_deactivated_at: now },
      })
      .eq("id", r.id)
      .eq("status", "active");
    if (!error) off.push(r.id);
  }
  return off;
}
