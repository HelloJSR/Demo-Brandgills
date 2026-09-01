import { createClient } from "@/lib/supabase/server";
import type { CreatorProfile } from "@brandgills/shared";

export interface DashboardData {
  creatorProfile: CreatorProfile | null;
  socialAccounts: { platform: string; followers: number; engagement: number; connected: boolean }[];
  portfolioCount: number;
  servicesCount: number;
  activeCollaborations: number;
  invitations: number;
  upcomingDeliverables: number;
  onTimeDeliveryPct: number;
  earningsThisMonth: number;
  earningsSegments: { label: string; value: number; valueLabel: string }[];
  avgRating: number;
  ratingCount: number;
  pendingActions: { title: string; meta: string }[];
  upcomingMeetings: { date: string; title: string; type: string }[];
  profileCompletionPct: number;
}

const ACTIVE_STAGES = ["scheduling", "content_creation", "content_submission", "review", "revision"];

export async function getCreatorDashboardData(profileId: string): Promise<DashboardData> {
  const supabase = await createClient();
  const startOfMonth = new Date();
  startOfMonth.setDate(1);
  startOfMonth.setHours(0, 0, 0, 0);
  const today = new Date().toISOString().slice(0, 10);

  const [
    { data: creatorProfile },
    { data: socialAccounts },
    { count: portfolioCount },
    { count: servicesCount },
    { data: collaborations },
    { data: walletTx },
    { data: reviews },
    { data: calendarEvents },
  ] = await Promise.all([
    supabase.from("creator_profiles").select("*").eq("profile_id", profileId).maybeSingle<CreatorProfile>(),
    supabase.from("social_accounts").select("platform, followers, engagement, connected").eq("creator_id", profileId),
    supabase.from("portfolio_items").select("id", { count: "exact", head: true }).eq("creator_id", profileId),
    supabase.from("creator_services").select("id", { count: "exact", head: true }).eq("creator_id", profileId),
    supabase.from("collaborations").select("id, stage").eq("creator_id", profileId),
    supabase
      .from("wallet_transactions")
      .select("type, amount, direction")
      .eq("profile_id", profileId)
      .gte("created_at", startOfMonth.toISOString()),
    supabase.from("reviews").select("rating").eq("reviewee_id", profileId),
    supabase
      .from("calendar_events")
      .select("event_date, title, event_type")
      .eq("profile_id", profileId)
      .gte("event_date", today)
      .order("event_date", { ascending: true })
      .limit(5),
  ]);

  const collabIds = (collaborations ?? []).map((c) => c.id);
  const { data: deliverables } = collabIds.length
    ? await supabase
        .from("deliverables")
        .select("id, type, status, due_date, collaboration_id")
        .in("collaboration_id", collabIds)
    : { data: [] as { id: string; type: string; status: string; due_date: string | null; collaboration_id: string }[] };

  const activeCollaborations = (collaborations ?? []).filter((c) => ACTIVE_STAGES.includes(c.stage)).length;
  const invitations = (collaborations ?? []).filter((c) => c.stage === "invitation").length;
  const upcomingDeliverables = (deliverables ?? []).filter((d) => !["approved", "rejected"].includes(d.status)).length;
  const approvedCount = (deliverables ?? []).filter((d) => d.status === "approved").length;
  const onTimeDeliveryPct = deliverables && deliverables.length > 0 ? (approvedCount / deliverables.length) * 100 : 0;

  const credits = (walletTx ?? []).filter((t) => t.direction === "credit");
  const earningsThisMonth = credits.reduce((s, t) => s + Number(t.amount), 0);
  const byType = new Map<string, number>();
  for (const t of credits) byType.set(t.type, (byType.get(t.type) ?? 0) + Number(t.amount));
  const earningsSegments = Array.from(byType.entries()).map(([label, value]) => ({
    label,
    value,
    valueLabel: "₹" + value.toLocaleString("en-IN"),
  }));

  const ratingCount = reviews?.length ?? 0;
  const avgRating = ratingCount > 0 ? (reviews ?? []).reduce((s, r) => s + Number(r.rating), 0) / ratingCount : 0;

  const pendingActions = (deliverables ?? [])
    .filter((d) => ["pending", "revision_requested"].includes(d.status))
    .slice(0, 3)
    .map((d) => ({
      title: `${d.type} deliverable ${d.status === "revision_requested" ? "needs revision" : "is due"}`,
      meta: d.due_date ? `Due ${new Date(d.due_date).toLocaleDateString("en-IN", { day: "2-digit", month: "short" })}` : "No due date set",
    }));

  const upcomingMeetings = (calendarEvents ?? []).map((e) => ({
    date: new Date(e.event_date).toLocaleDateString("en-IN", { day: "2-digit", month: "short" }),
    title: e.title,
    type: e.event_type,
  }));

  const completionChecks = [
    !!creatorProfile?.bio,
    (creatorProfile?.categories?.length ?? 0) > 0,
    !!creatorProfile?.location,
    !!creatorProfile?.price_from,
    (socialAccounts?.length ?? 0) > 0,
    (portfolioCount ?? 0) > 0,
    (servicesCount ?? 0) > 0,
  ];
  const profileCompletionPct = (completionChecks.filter(Boolean).length / completionChecks.length) * 100;

  return {
    creatorProfile: creatorProfile ?? null,
    socialAccounts: socialAccounts ?? [],
    portfolioCount: portfolioCount ?? 0,
    servicesCount: servicesCount ?? 0,
    activeCollaborations,
    invitations,
    upcomingDeliverables,
    onTimeDeliveryPct,
    earningsThisMonth,
    earningsSegments,
    avgRating,
    ratingCount,
    pendingActions,
    upcomingMeetings,
    profileCompletionPct,
  };
}
