import { createClient } from "@/lib/supabase/server";
import type { AccountStatus, AccountType } from "@brandgills/shared";

// Platform-wide KPIs for the Admin Dashboard (proposal §4.18: "platform
// statistics, active users, campaigns, revenue, memberships, AI usage,
// pending approvals and operational KPIs").

const DONE_STAGES = ["payment", "completion", "rating"];
const CLOSED_STAGES = [...DONE_STAGES, "declined", "cancelled"];
const LIVE_CAMPAIGN_STATUSES = ["published", "applications_open", "creator_selection", "negotiation", "agreement_pending", "in_progress", "content_review"];

export interface AdminDashboardData {
  users: { total: number; active: number; newLast30: number; byRole: Record<string, number> };
  campaigns: { total: number; live: number; completed: number };
  collaborations: { active: number; completed: number; gmv: number };
  finance: { commission: number; escrowDeposits: number; payoutsReleased: number; withdrawalsPaid: number };
  memberships: { active: number };
  ai: { callsLast30: number; creditsLast30: number };
  attention: { unsignedAgreements: number; overdueDeliverables: number; draftCampaigns: number };
  signupsByDay: { label: string; count: number }[];
  /** Sign-ups in the 14 days before the charted window (for the trend). */
  signupsPrev14: number;
  recentSignups: { id: string; account_type: AccountType; status: AccountStatus; full_name: string | null; business_name: string | null; username: string | null; created_at: string }[];
}

function sum(rows: { amount?: number | null; platform_fee?: number | null }[] | null, key: "amount" | "platform_fee" = "amount"): number {
  return (rows ?? []).reduce((s, r) => s + Number(r[key] ?? 0), 0);
}

export async function getAdminDashboardData(): Promise<AdminDashboardData> {
  const supabase = await createClient();
  const now = new Date();
  const since30 = new Date(now.getTime() - 30 * 86_400_000).toISOString();
  const since14 = new Date(now.getTime() - 13 * 86_400_000);
  since14.setHours(0, 0, 0, 0);
  const today = now.toISOString().slice(0, 10);

  const count = (q: PromiseLike<{ count: number | null }>) => q.then((r) => r.count ?? 0);

  const [
    total,
    active,
    newLast30,
    creators,
    brands,
    agencies,
    sales,
    campaignsTotal,
    campaignsLive,
    campaignsCompleted,
    collabsActive,
    { data: doneCollabs },
    { data: payouts },
    { data: escrow },
    { data: withdrawals },
    membershipsActive,
    { data: aiRows },
    unsignedAgreements,
    overdueDeliverables,
    draftCampaigns,
    { data: recentSignups },
    { data: signupRows },
    signupsPrev14,
  ] = await Promise.all([
    count(supabase.from("profiles").select("id", { count: "exact", head: true })),
    count(supabase.from("profiles").select("id", { count: "exact", head: true }).eq("status", "active")),
    count(supabase.from("profiles").select("id", { count: "exact", head: true }).gte("created_at", since30)),
    count(supabase.from("profiles").select("id", { count: "exact", head: true }).eq("account_type", "creator")),
    count(supabase.from("profiles").select("id", { count: "exact", head: true }).eq("account_type", "brand")),
    count(supabase.from("profiles").select("id", { count: "exact", head: true }).eq("account_type", "agency")),
    count(supabase.from("profiles").select("id", { count: "exact", head: true }).eq("account_type", "sales")),
    count(supabase.from("campaigns").select("id", { count: "exact", head: true })),
    count(supabase.from("campaigns").select("id", { count: "exact", head: true }).in("status", LIVE_CAMPAIGN_STATUSES)),
    count(supabase.from("campaigns").select("id", { count: "exact", head: true }).eq("status", "completed")),
    count(supabase.from("collaborations").select("id", { count: "exact", head: true }).not("stage", "in", `(${CLOSED_STAGES.join(",")})`)),
    supabase.from("collaborations").select("amount").in("stage", DONE_STAGES).limit(5000),
    supabase.from("wallet_transactions").select("amount, platform_fee").eq("type", "collaboration_payout").limit(5000),
    supabase.from("wallet_transactions").select("amount").eq("type", "escrow_deposit").limit(5000),
    supabase.from("withdrawal_requests").select("amount").eq("status", "paid").limit(5000),
    count(supabase.from("profiles").select("id", { count: "exact", head: true }).gt("membership_expires_at", now.toISOString())),
    supabase.from("ai_usage_logs").select("credits_used").gte("created_at", since30).limit(10000),
    count(supabase.from("agreements").select("id", { count: "exact", head: true }).eq("status", "pending_signature")),
    count(supabase.from("deliverables").select("id", { count: "exact", head: true }).lt("due_date", today).in("status", ["pending", "revision_requested"])),
    count(supabase.from("campaigns").select("id", { count: "exact", head: true }).eq("status", "draft")),
    supabase
      .from("profiles")
      .select("id, account_type, status, full_name, business_name, username, created_at")
      .order("created_at", { ascending: false })
      .limit(8),
    supabase.from("profiles").select("created_at").gte("created_at", since14.toISOString()).limit(5000),
    count(
      supabase
        .from("profiles")
        .select("id", { count: "exact", head: true })
        .gte("created_at", new Date(since14.getTime() - 14 * 86_400_000).toISOString())
        .lt("created_at", since14.toISOString()),
    ),
  ]);

  const signupsByDay: { label: string; count: number }[] = [];
  const perDay = new Map<string, number>();
  for (const r of (signupRows ?? []) as { created_at: string }[]) {
    const key = new Date(r.created_at).toLocaleDateString("en-CA");
    perDay.set(key, (perDay.get(key) ?? 0) + 1);
  }
  for (let i = 0; i < 14; i++) {
    const d = new Date(since14.getTime() + i * 86_400_000);
    signupsByDay.push({
      label: d.toLocaleDateString("en-IN", { day: "2-digit", month: "short" }),
      count: perDay.get(d.toLocaleDateString("en-CA")) ?? 0,
    });
  }

  return {
    users: { total, active, newLast30, byRole: { creator: creators, brand: brands, agency: agencies, sales } },
    campaigns: { total: campaignsTotal, live: campaignsLive, completed: campaignsCompleted },
    collaborations: { active: collabsActive, completed: (doneCollabs ?? []).length, gmv: sum(doneCollabs) },
    finance: {
      commission: sum(payouts, "platform_fee"),
      escrowDeposits: sum(escrow),
      payoutsReleased: sum(payouts),
      withdrawalsPaid: sum(withdrawals),
    },
    memberships: { active: membershipsActive },
    ai: {
      callsLast30: (aiRows ?? []).length,
      creditsLast30: ((aiRows ?? []) as { credits_used: number }[]).reduce((s, r) => s + (r.credits_used ?? 0), 0),
    },
    attention: { unsignedAgreements, overdueDeliverables, draftCampaigns },
    signupsByDay,
    signupsPrev14,
    recentSignups: (recentSignups ?? []) as AdminDashboardData["recentSignups"],
  };
}
