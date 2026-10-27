import "server-only";
import { createClient } from "@/lib/supabase/server";

// Real numbers for Admin → Credits & Commission: what credit packs earned in
// the last 30 days (against the 30 before), and how each package sells.
// Read from credit_transactions (type credit_purchase), which both the online
// payment path and the demo path write. A purchase is matched to a package by
// the number of credits it carried.

const DAY = 86_400_000;

export interface PackageSales {
  sold: number;
  /** Share of all pack sales in the last 30 days, 0-100. */
  share: number;
  /** Purchases per week, oldest to newest (8 weeks). */
  trend: number[];
}

export interface PricingInsights {
  revenueInr: number;
  /** % change against the 30 days before; null when there was nothing before. */
  revenueDelta: number | null;
  creditsSold: number;
  creditsDelta: number | null;
  /** Revenue per credit, in INR. */
  avgPerCreditInr: number;
  avgDelta: number | null;
  revenueTrend: number[];
  creditsTrend: number[];
  best: { label: string; sold: number; share: number } | null;
  totalSold: number;
  perPackage: Record<string, PackageSales>;
}

interface Row {
  amount: number;
  price_inr: number | null;
  created_at: string;
}

const pct = (cur: number, prev: number) => (prev > 0 ? Math.round(((cur - prev) / prev) * 100) : null);

export async function getPricingInsights(packages: { id: string; label: string; credits: number }[]): Promise<PricingInsights> {
  const supabase = await createClient();
  const now = Date.now();
  const since = new Date(now - 60 * DAY).toISOString();
  const { data } = await supabase.from("credit_transactions").select("amount, price_inr, created_at").eq("type", "credit_purchase").gte("created_at", since).limit(5000);
  const rows = (data ?? []) as Row[];

  const age = (r: Row) => now - new Date(r.created_at).getTime();
  const current = rows.filter((r) => age(r) <= 30 * DAY);
  const before = rows.filter((r) => age(r) > 30 * DAY);
  const sum = (list: Row[], pick: (r: Row) => number) => list.reduce((s, r) => s + pick(r), 0);
  const revenue = sum(current, (r) => Number(r.price_inr ?? 0));
  const prevRevenue = sum(before, (r) => Number(r.price_inr ?? 0));
  const credits = sum(current, (r) => Number(r.amount));
  const prevCredits = sum(before, (r) => Number(r.amount));
  const avg = credits ? revenue / credits : 0;
  const prevAvg = prevCredits ? prevRevenue / prevCredits : 0;

  // Weekly buckets (newest last) over the last 8 weeks, from the same rows.
  const weekly = (list: Row[], pick: (r: Row) => number) => {
    const out = Array<number>(8).fill(0);
    for (const r of list) {
      const w = Math.floor(age(r) / (7 * DAY));
      if (w < 8) out[7 - w] += pick(r);
    }
    return out;
  };

  const perPackage: Record<string, PackageSales> = {};
  for (const p of packages) perPackage[p.id] = { sold: 0, share: 0, trend: Array<number>(8).fill(0) };
  const byCredits = new Map(packages.map((p) => [p.credits, p.id]));
  for (const r of rows) {
    const id = byCredits.get(Number(r.amount));
    if (!id) continue;
    const w = Math.floor(age(r) / (7 * DAY));
    if (w < 8) perPackage[id].trend[7 - w] += 1;
    if (age(r) <= 30 * DAY) perPackage[id].sold += 1;
  }
  const totalSold = Object.values(perPackage).reduce((s, p) => s + p.sold, 0);
  for (const p of Object.values(perPackage)) p.share = totalSold ? Math.round((p.sold / totalSold) * 100) : 0;
  const top = packages.map((p) => ({ label: p.label, ...perPackage[p.id] })).sort((a, b) => b.sold - a.sold)[0];

  return {
    revenueInr: revenue,
    revenueDelta: pct(revenue, prevRevenue),
    creditsSold: credits,
    creditsDelta: pct(credits, prevCredits),
    avgPerCreditInr: avg,
    avgDelta: prevAvg ? pct(avg, prevAvg) : null,
    revenueTrend: weekly(rows, (r) => Number(r.price_inr ?? 0)),
    creditsTrend: weekly(rows, (r) => Number(r.amount)),
    best: top && top.sold > 0 ? { label: top.label, sold: top.sold, share: top.share } : null,
    totalSold,
    perPackage,
  };
}
