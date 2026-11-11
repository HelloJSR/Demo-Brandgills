import { createClient } from "@/lib/supabase/server";
import { getPublicProfilesByIds } from "@/lib/collaboration-data";

export type EarningStatus = "In escrow" | "Paid to wallet" | "Barter reward";

export interface EarningRow {
  id: string;
  date: string;
  collaborationId: string | null;
  brandName: string;
  title: string;
  type: "Paid" | "Barter";
  /** INR; 0 for a barter. */
  amount: number;
  /** Barter: what the creator received instead of money. */
  reward: string | null;
  status: EarningStatus;
}

export interface CreatorEarnings {
  rows: EarningRow[];
  totalEarned: number;
  inEscrow: number;
  withdrawn: number;
  withdrawalPending: number;
}

/** Stages where the brand's money is held for the creator until the content is approved. */
const HELD_STAGES = ["escrow_funded", "content_creation", "content_submission", "review", "revision", "approval", "payment"];
const DONE_STAGES = ["completion", "rating"];

export async function getCreatorEarnings(creatorId: string): Promise<CreatorEarnings> {
  const supabase = await createClient();
  const [{ data: collabs }, { data: payouts }, withdrawalsRes] = await Promise.all([
    supabase.from("collaborations").select("id, brand_id, campaign_id, stage, amount, updated_at, created_at").eq("creator_id", creatorId),
    supabase
      .from("wallet_transactions")
      .select("id, collaboration_id, amount, created_at, description")
      .eq("profile_id", creatorId)
      .eq("type", "collaboration_payout")
      .order("created_at", { ascending: false })
      .limit(1000),
    supabase.from("withdrawal_requests").select("amount, status").eq("creator_id", creatorId).limit(1000),
  ]);
  const deals = (collabs ?? []) as { id: string; brand_id: string; campaign_id: string | null; stage: string; amount: number | null; updated_at: string; created_at: string }[];
  const campaignIds = Array.from(new Set(deals.map((d) => d.campaign_id).filter((id): id is string => !!id)));
  const [brands, { data: campaigns }] = await Promise.all([
    getPublicProfilesByIds(Array.from(new Set(deals.map((d) => d.brand_id)))),
    campaignIds.length ? supabase.from("campaigns").select("id, title, campaign_type, eligibility").in("id", campaignIds) : Promise.resolve({ data: [] }),
  ]);
  const campaignOf = new Map(((campaigns ?? []) as { id: string; title: string; campaign_type: string; eligibility: { barter_offer?: string } | null }[]).map((c) => [c.id, c]));
  const dealOf = new Map(deals.map((d) => [d.id, d]));
  const describe = (d: (typeof deals)[number] | undefined) => {
    const brand = d ? brands.get(d.brand_id) : undefined;
    const c = d?.campaign_id ? campaignOf.get(d.campaign_id) : undefined;
    const barter = c?.campaign_type === "barter" || (!!d && !(Number(d.amount) > 0));
    return {
      brandName: brand?.business_name || brand?.full_name || "Brand",
      title: c?.title ?? "Direct collaboration",
      type: (barter ? "Barter" : "Paid") as "Paid" | "Barter",
      reward: barter ? (c?.eligibility?.barter_offer ?? "Product / service") : null,
    };
  };

  const rows: EarningRow[] = [];
  for (const p of (payouts ?? []) as { id: string; collaboration_id: string | null; amount: number; created_at: string }[]) {
    const d = p.collaboration_id ? dealOf.get(p.collaboration_id) : undefined;
    rows.push({ id: `p-${p.id}`, date: p.created_at, collaborationId: p.collaboration_id, ...describe(d), type: "Paid", reward: null, amount: Number(p.amount), status: "Paid to wallet" });
  }
  for (const d of deals) {
    const amount = Number(d.amount ?? 0);
    if (HELD_STAGES.includes(d.stage) && amount > 0) rows.push({ id: `h-${d.id}`, date: d.updated_at, collaborationId: d.id, ...describe(d), amount, status: "In escrow" });
    if (DONE_STAGES.includes(d.stage) && !(amount > 0)) rows.push({ id: `b-${d.id}`, date: d.updated_at, collaborationId: d.id, ...describe(d), amount: 0, status: "Barter reward" });
  }
  rows.sort((a, b) => b.date.localeCompare(a.date));

  const withdrawals = (withdrawalsRes.data ?? []) as { amount: number; status: string }[];
  return {
    rows,
    totalEarned: rows.filter((r) => r.status === "Paid to wallet").reduce((s, r) => s + r.amount, 0),
    inEscrow: rows.filter((r) => r.status === "In escrow").reduce((s, r) => s + r.amount, 0),
    withdrawn: withdrawals.filter((w) => w.status === "paid").reduce((s, w) => s + Number(w.amount), 0),
    withdrawalPending: withdrawals.filter((w) => w.status === "pending").reduce((s, w) => s + Number(w.amount), 0),
  };
}
