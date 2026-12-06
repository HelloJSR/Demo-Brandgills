import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";

// A user's credits in two balances, shown side by side on the dashboard and on
// My Credits:
//   • Membership credits: come with a plan (or its trial) and expire when the
//     billing period renews (migration 0113 stamps that date on them).
//   • Top-up credits: bought packs, refunds, bonuses and admin grants; no expiry
//     (unless the admin sets a credit validity in Payout rules).
// The ledger is replayed the same way the database spends credits
// (expire_credits, migration 0044): each spend uses the credits that expire
// soonest first, so membership credits are used before top-up credits.

export interface CreditBuckets {
  membership: number;
  /** When the membership credits expire (the soonest batch), if any. */
  membershipExpiresAt: string | null;
  topUp: number;
  /** Top-up credits only expire when the admin has set a validity: the next batch. */
  topUpNextExpiry: { amount: number; at: string } | null;
  total: number;
  /** The membership plan is still running. */
  planActive: boolean;
}

type Row = { type: string; direction: string; amount: number; expires_at: string | null; created_at: string };
type Lot = { amount: number; exp: number | null; expIso: string | null; membership: boolean };

const isMembership = (type: string) => type === "membership_credits";

export async function getCreditBuckets(profile: { id: string; credits?: number | null; membership_expires_at?: string | null }): Promise<CreditBuckets> {
  const balance = Math.max(0, Number(profile.credits ?? 0));
  const planActive = !!profile.membership_expires_at && new Date(profile.membership_expires_at).getTime() > Date.now();
  const { data, error } = await createAdminClient()
    .from("credit_transactions")
    .select("type, direction, amount, expires_at, created_at")
    .eq("profile_id", profile.id)
    .order("created_at", { ascending: true })
    .order("id", { ascending: true })
    .limit(10000);
  if (error) return { membership: 0, membershipExpiresAt: null, topUp: balance, topUpNextExpiry: null, total: balance, planActive };

  const lots: Lot[] = [];
  const expireUpTo = (t: number) => {
    for (const l of lots) if (l.amount > 0 && l.exp !== null && l.exp <= t) l.amount = 0;
  };
  for (const r of (data ?? []) as Row[]) {
    const at = new Date(r.created_at).getTime();
    expireUpTo(at);
    if (r.type === "credit_expiry") continue;
    const amount = Math.max(0, Number(r.amount) || 0);
    if (r.direction === "credit") {
      const exp = r.expires_at ? new Date(r.expires_at).getTime() : null;
      lots.push({ amount, exp, expIso: r.expires_at, membership: isMembership(r.type) });
      continue;
    }
    // A spend: soonest-expiring credits first, credits without an expiry last, oldest first on a tie.
    let need = amount;
    while (need > 0) {
      let best: Lot | null = null;
      for (const l of lots) {
        if (l.amount <= 0) continue;
        if (!best || (l.exp !== null && (best.exp === null || l.exp < best.exp))) best = l;
      }
      if (!best) break;
      const take = Math.min(need, best.amount);
      best.amount -= take;
      need -= take;
    }
  }
  expireUpTo(Date.now());

  let membership = lots.filter((l) => l.membership).reduce((n, l) => n + l.amount, 0);
  let topUp = lots.filter((l) => !l.membership).reduce((n, l) => n + l.amount, 0);
  // The stored balance is the truth: anything the ledger can't explain counts as top-up.
  if (membership + topUp !== balance) {
    membership = Math.min(membership, balance);
    topUp = balance - membership;
  }

  const live = lots.filter((l) => l.amount > 0 && l.expIso);
  const soonest = (list: Lot[]) => list.reduce<Lot | null>((a, l) => (!a || (l.exp ?? Infinity) < (a.exp ?? Infinity) ? l : a), null);
  const nextMembership = soonest(live.filter((l) => l.membership));
  const nextTopUp = soonest(live.filter((l) => !l.membership));
  const sameDay = (a: Lot, b: Lot) => a.expIso!.slice(0, 10) === b.expIso!.slice(0, 10);

  return {
    membership,
    // Older plan credits have no date stamped on them: they go with the current plan's period.
    membershipExpiresAt: membership > 0 ? (nextMembership?.expIso ?? profile.membership_expires_at ?? null) : null,
    topUp,
    topUpNextExpiry:
      nextTopUp && topUp > 0
        ? { amount: Math.min(topUp, live.filter((l) => !l.membership && sameDay(l, nextTopUp)).reduce((n, l) => n + l.amount, 0)), at: nextTopUp.expIso! }
        : null,
    total: balance,
    planActive,
  };
}
