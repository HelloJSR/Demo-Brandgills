import { createClient } from "@/lib/supabase/server";

// Performance numbers for the admin "All Users" lists — used to compare and
// rank creators and brands. Every figure is read straight from the ledgers
// (reviews, collaborations, social accounts, wallet transactions, campaigns);
// nothing is estimated. Aggregates are read in one pass each (capped) rather
// than per user, so a page of 25 rows costs five queries, not 125.

export interface UserMetrics {
  /** Average of the reviews this user received (0 when none). */
  rating: number;
  reviews: number;
  /** Collaborations that reached payment / completion / rating. */
  completed: number;
  /** Creators: total followers across connected social accounts. */
  followers: number;
  /** Creators: lifetime payouts received (INR). */
  earned: number;
  /** Brands: money secured for collaborations (INR). */
  spent: number;
  /** Brands: campaigns posted. */
  campaigns: number;
}

const EMPTY: UserMetrics = { rating: 0, reviews: 0, completed: 0, followers: 0, earned: 0, spent: 0, campaigns: 0 };
const DONE = ["payment", "completion", "rating"];
const CAP = 20000;

export async function loadUserMetrics(): Promise<Map<string, UserMetrics>> {
  const supabase = await createClient();
  const [{ data: reviews }, { data: collabs }, { data: socials }, { data: ledger }, { data: campaigns }] = await Promise.all([
    supabase.from("reviews").select("reviewee_id, rating").limit(CAP),
    supabase.from("collaborations").select("brand_id, creator_id").in("stage", DONE).limit(CAP),
    supabase.from("social_accounts").select("creator_id, followers").limit(CAP),
    supabase.from("wallet_transactions").select("profile_id, type, amount").in("type", ["collaboration_payout", "escrow_hold", "escrow_refund"]).limit(CAP),
    supabase.from("campaigns").select("brand_id").limit(CAP),
  ]);

  const map = new Map<string, UserMetrics>();
  const at = (id: string | null | undefined) => {
    if (!id) return { ...EMPTY };
    let m = map.get(id);
    if (!m) map.set(id, (m = { ...EMPTY }));
    return m;
  };

  const ratingSum = new Map<string, number>();
  for (const r of reviews ?? []) {
    const m = at(r.reviewee_id);
    m.reviews += 1;
    ratingSum.set(r.reviewee_id, (ratingSum.get(r.reviewee_id) ?? 0) + Number(r.rating));
  }
  for (const [id, sum] of ratingSum) {
    const m = map.get(id)!;
    m.rating = Math.round((sum / m.reviews) * 10) / 10;
  }
  for (const c of collabs ?? []) {
    at(c.brand_id).completed += 1;
    at(c.creator_id).completed += 1;
  }
  for (const s of socials ?? []) at(s.creator_id).followers += Number(s.followers ?? 0);
  for (const t of ledger ?? []) {
    const m = at(t.profile_id);
    const amount = Number(t.amount ?? 0);
    if (t.type === "collaboration_payout") m.earned += amount;
    else if (t.type === "escrow_hold") m.spent += amount;
    else m.spent -= amount; // refunds give the money back
  }
  for (const c of campaigns ?? []) at(c.brand_id).campaigns += 1;
  return map;
}

export function metricsFor(map: Map<string, UserMetrics>, id: string): UserMetrics {
  return map.get(id) ?? EMPTY;
}
