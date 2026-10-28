import "server-only";
import { createClient } from "@/lib/supabase/server";
import { getPublicProfilesByIds } from "@/lib/collaboration-data";
import type { DateBounds } from "@/lib/date-range";

// Creator → Reports: earnings, collaboration performance, delivery,
// applications and audience growth — all from the creator's own rows.

const DONE = new Set(["completion", "rating"]);
const CLOSED = new Set(["completion", "rating", "cancelled", "declined"]);

export interface ReportCollab {
  id: string;
  brandId: string;
  brandName: string;
  campaignTitle: string | null;
  platform: string | null;
  stage: string;
  amount: number;
  createdAt: string;
  deadline: string | null;
  deliverablesTotal: number;
  deliverablesApproved: number;
  onTime: number;
  revisions: number;
  /** Net paid to the creator for this collaboration. */
  earned: number;
  fee: number;
  paidAt: string | null;
}

export interface CreatorReport {
  collabs: ReportCollab[];
  totalEarned: number;
  totalFees: number;
  monthEarned: number;
  withdrawn: number;
  active: number;
  completed: number;
  applications: { total: number; accepted: number; rejected: number; pending: number };
  deliverables: { total: number; approved: number; onTime: number; revisions: number };
  rating: { avg: number | null; count: number };
  earningsByMonth: { label: string; count: number }[];
  followersByWeek: { label: string; count: number }[];
  platforms: { platform: string; followers: number; engagement: number; growth: number | null; collabs: number; earned: number }[];
}

export async function getCreatorReport(creatorId: string, bounds: DateBounds = { fromIso: null, toIso: null }): Promise<CreatorReport> {
  const supabase = await createClient();
  // Date filter (Reports → All time / Today / … / custom): applied to the
  // collaborations, money, applications and reviews in the period.
  const within = <T extends { gte: (c: string, v: string) => T; lt: (c: string, v: string) => T }>(q: T, col = "created_at"): T => {
    let out = q;
    if (bounds.fromIso) out = out.gte(col, bounds.fromIso);
    if (bounds.toIso) out = out.lt(col, bounds.toIso);
    return out;
  };
  const since = new Date(Date.now() - 90 * 86_400_000).toISOString();

  const [{ data: collabs }, { data: wallet }, { data: apps }, { data: reviews }, { data: socials }, { data: snaps }] = await Promise.all([
    within(supabase.from("collaborations").select("id, brand_id, campaign_id, stage, amount, platform, created_at, deadline").eq("creator_id", creatorId)).order("created_at", { ascending: false }).limit(1000),
    within(supabase.from("wallet_transactions").select("type, amount, platform_fee, collaboration_id, direction, created_at").eq("profile_id", creatorId)).limit(5000),
    within(supabase.from("campaign_applications").select("status").eq("creator_id", creatorId), "applied_at").limit(5000),
    within(supabase.from("reviews").select("rating").eq("reviewee_id", creatorId)).limit(1000),
    supabase.from("social_accounts").select("platform, followers, engagement").eq("creator_id", creatorId),
    supabase.from("social_engagement_snapshots").select("platform, followers, captured_at").eq("creator_id", creatorId).gte("captured_at", since).order("captured_at").limit(5000),
  ]);

  const rows = collabs ?? [];
  const ids = rows.map((c) => c.id);
  const campaignIds = [...new Set(rows.map((c) => c.campaign_id).filter((x): x is string => !!x))];
  const [{ data: deliverables }, { data: campaigns }, brands] = await Promise.all([
    ids.length ? supabase.from("deliverables").select("collaboration_id, status, due_date, updated_at, feedback").in("collaboration_id", ids) : Promise.resolve({ data: [] }),
    campaignIds.length ? supabase.from("campaigns").select("id, title").in("id", campaignIds) : Promise.resolve({ data: [] }),
    getPublicProfilesByIds([...new Set(rows.map((c) => c.brand_id))]),
  ]);
  const titleOf = new Map(((campaigns ?? []) as { id: string; title: string }[]).map((c) => [c.id, c.title]));
  const dl = (deliverables ?? []) as { collaboration_id: string; status: string; due_date: string | null; updated_at: string; feedback: string | null }[];
  const tx = (wallet ?? []) as { type: string; amount: number; platform_fee: number | null; collaboration_id: string | null; direction: string; created_at: string }[];
  const payouts = tx.filter((t) => t.type === "collaboration_payout");

  const isOnTime = (d: (typeof dl)[number]) => d.status === "approved" && (!d.due_date || d.updated_at.slice(0, 10) <= d.due_date);
  const list: ReportCollab[] = rows.map((c) => {
    const mine = dl.filter((d) => d.collaboration_id === c.id);
    const pay = payouts.filter((p) => p.collaboration_id === c.id);
    const b = brands.get(c.brand_id);
    return {
      id: c.id,
      brandId: c.brand_id,
      brandName: b?.business_name || b?.full_name || "Brand",
      campaignTitle: c.campaign_id ? titleOf.get(c.campaign_id) ?? null : null,
      platform: c.platform,
      stage: c.stage,
      amount: Number(c.amount ?? 0),
      createdAt: c.created_at,
      deadline: c.deadline,
      deliverablesTotal: mine.length,
      deliverablesApproved: mine.filter((d) => d.status === "approved").length,
      onTime: mine.filter(isOnTime).length,
      revisions: mine.filter((d) => d.status === "revision_requested" || (d.status !== "approved" && !!d.feedback)).length,
      earned: pay.reduce((a, p) => a + Number(p.amount), 0),
      fee: pay.reduce((a, p) => a + Number(p.platform_fee ?? 0), 0),
      paidAt: pay.map((p) => p.created_at).sort().at(-1) ?? null,
    };
  });

  const monthKey = (d: Date) => d.toISOString().slice(0, 7);
  const now = new Date();
  const earningsByMonth = Array.from({ length: 6 }, (_, i) => {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - (5 - i), 1));
    const key = monthKey(d);
    return { label: d.toLocaleDateString("en-GB", { month: "short" }), count: Math.round(payouts.filter((p) => p.created_at.slice(0, 7) === key).reduce((a, p) => a + Number(p.amount), 0)) };
  });

  // Audience: total followers per week over the last ~13 weeks (latest snapshot per platform that week).
  const snapRows = (snaps ?? []) as { platform: string; followers: number; captured_at: string }[];
  const followersByWeek = Array.from({ length: 13 }, (_, i) => {
    const end = new Date(Date.now() - (12 - i) * 7 * 86_400_000);
    const latest = new Map<string, number>();
    for (const s of snapRows) if (new Date(s.captured_at) <= end) latest.set(s.platform, Number(s.followers));
    return { label: end.toLocaleDateString("en-GB", { day: "numeric", month: "short" }), count: [...latest.values()].reduce((a, b) => a + b, 0) };
  });

  const platforms = ((socials ?? []) as { platform: string; followers: number; engagement: number }[]).map((s) => {
    const first = snapRows.find((x) => x.platform === s.platform);
    const onPlatform = list.filter((c) => (c.platform ?? "").toLowerCase() === s.platform.toLowerCase());
    return {
      platform: s.platform,
      followers: Number(s.followers ?? 0),
      engagement: Number(s.engagement ?? 0),
      growth: first && first.followers > 0 ? Math.round(((Number(s.followers) - first.followers) / first.followers) * 1000) / 10 : null,
      collabs: onPlatform.length,
      earned: onPlatform.reduce((a, c) => a + c.earned, 0),
    };
  });

  const a = (apps ?? []) as { status: string }[];
  const ratings = ((reviews ?? []) as { rating: number }[]).map((r) => Number(r.rating));
  const thisMonth = monthKey(now);

  return {
    collabs: list,
    totalEarned: payouts.reduce((s, p) => s + Number(p.amount), 0),
    // Older payouts held the fee back at release; now it is taken on each withdrawal.
    totalFees: payouts.reduce((s, p) => s + Number(p.platform_fee ?? 0), 0) + tx.filter((t) => t.type === "withdrawal").reduce((s, t) => s + Number(t.platform_fee ?? 0), 0),
    monthEarned: payouts.filter((p) => p.created_at.slice(0, 7) === thisMonth).reduce((s, p) => s + Number(p.amount), 0),
    withdrawn: tx.filter((t) => t.type === "withdrawal").reduce((s, t) => s + Number(t.amount), 0),
    active: list.filter((c) => !CLOSED.has(c.stage)).length,
    completed: list.filter((c) => DONE.has(c.stage)).length,
    applications: {
      total: a.length,
      accepted: a.filter((x) => x.status === "selected").length,
      rejected: a.filter((x) => x.status === "rejected").length,
      pending: a.filter((x) => x.status === "applied" || x.status === "under_review").length,
    },
    deliverables: {
      total: dl.length,
      approved: dl.filter((d) => d.status === "approved").length,
      onTime: dl.filter(isOnTime).length,
      revisions: dl.filter((d) => d.status === "revision_requested").length,
    },
    rating: { avg: ratings.length ? Math.round((ratings.reduce((x, y) => x + y, 0) / ratings.length) * 10) / 10 : null, count: ratings.length },
    earningsByMonth,
    followersByWeek,
    platforms,
  };
}
