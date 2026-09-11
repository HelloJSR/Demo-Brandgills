import { createClient } from "@/lib/supabase/server";
import { getPublicProfilesByIds } from "@/lib/collaboration-data";
import type { CreatorProfile, CollabStage } from "@brandgills/shared";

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
  earningsLastMonth: number;
  earningsSegments: { label: string; value: number; valueLabel: string }[];
  avgRating: number;
  ratingCount: number;
  pendingActions: { title: string; meta: string }[];
  upcomingMeetings: { date: string; title: string; type: string }[];
  profileCompletionPct: number;
  totalFollowers: number;
  avgEngagement: number;
  completedCount: number;
  successRatePct: number | null;
  endingSoonCount: number;
  activeCampaignCards: ActiveCampaignCard[];
  recentActivity: { id: string; category: string; title: string; sub: string | null; createdAt: string }[];
}

export interface ActiveCampaignCard {
  id: string;
  title: string;
  brandName: string;
  badgeLabel: string;
  badgeTone: "gold" | "info" | "warning" | "success";
  subText: string;
  ctaLabel: string;
  ctaHref: string;
}

const ACTIVE_STAGES = ["scheduling", "content_creation", "content_submission", "review", "revision"];
const ONGOING_STAGES = new Set([
  "negotiation",
  "agreement",
  "scheduling",
  "escrow_funded",
  "content_creation",
  "content_submission",
  "review",
  "revision",
  "approval",
  "payment",
]);
const COMPLETED_STAGES = new Set(["completion", "rating"]);
const TERMINAL_STAGES = new Set(["declined", "cancelled"]);

interface DeliverableRow {
  id: string;
  type: string;
  status: string;
  due_date: string | null;
  collaboration_id: string;
}

export async function getCreatorDashboardData(profileId: string): Promise<DashboardData> {
  const supabase = await createClient();
  const startOfMonth = new Date();
  startOfMonth.setDate(1);
  startOfMonth.setHours(0, 0, 0, 0);
  const startOfLastMonth = new Date(startOfMonth);
  startOfLastMonth.setMonth(startOfLastMonth.getMonth() - 1);
  const today = new Date().toISOString().slice(0, 10);
  const weekFromNow = new Date();
  weekFromNow.setDate(weekFromNow.getDate() + 7);

  const [
    { data: creatorProfile },
    { data: socialAccounts },
    { count: portfolioCount },
    { count: servicesCount },
    { data: collaborations },
    { data: walletTx },
    { data: walletTxLastMonth },
    { data: reviews },
    { data: calendarEvents },
    { data: notifications },
  ] = await Promise.all([
    supabase.from("creator_profiles").select("*").eq("profile_id", profileId).maybeSingle<CreatorProfile>(),
    supabase.from("social_accounts").select("platform, followers, engagement, connected").eq("creator_id", profileId),
    supabase.from("portfolio_items").select("id", { count: "exact", head: true }).eq("creator_id", profileId),
    supabase.from("creator_services").select("id", { count: "exact", head: true }).eq("creator_id", profileId),
    supabase.from("collaborations").select("id, campaign_id, brand_id, stage, amount, deadline").eq("creator_id", profileId),
    supabase
      .from("wallet_transactions")
      .select("type, amount, direction")
      .eq("profile_id", profileId)
      .gte("created_at", startOfMonth.toISOString()),
    supabase
      .from("wallet_transactions")
      .select("amount, direction")
      .eq("profile_id", profileId)
      .gte("created_at", startOfLastMonth.toISOString())
      .lt("created_at", startOfMonth.toISOString()),
    supabase.from("reviews").select("rating").eq("reviewee_id", profileId),
    supabase
      .from("calendar_events")
      .select("event_date, title, event_type")
      .eq("profile_id", profileId)
      .gte("event_date", today)
      .order("event_date", { ascending: true })
      .limit(5),
    supabase
      .from("notifications")
      .select("id, category, title, sub, created_at")
      .eq("profile_id", profileId)
      .order("created_at", { ascending: false })
      .limit(4),
  ]);

  const collabRows = collaborations ?? [];
  const collabIds = collabRows.map((c) => c.id);
  const { data: deliverables } = collabIds.length
    ? await supabase.from("deliverables").select("id, type, status, due_date, collaboration_id").in("collaboration_id", collabIds)
    : { data: [] as DeliverableRow[] };

  const activeCollaborations = collabRows.filter((c) => ACTIVE_STAGES.includes(c.stage)).length;
  const invitations = collabRows.filter((c) => c.stage === "invitation").length;
  const upcomingDeliverables = (deliverables ?? []).filter((d) => !["approved", "rejected"].includes(d.status)).length;
  const approvedCount = (deliverables ?? []).filter((d) => d.status === "approved").length;
  const onTimeDeliveryPct = deliverables && deliverables.length > 0 ? (approvedCount / deliverables.length) * 100 : 0;

  const completedCount = collabRows.filter((c) => COMPLETED_STAGES.has(c.stage)).length;
  const terminalCount = collabRows.filter((c) => TERMINAL_STAGES.has(c.stage)).length;
  const successRatePct = completedCount + terminalCount > 0 ? (completedCount / (completedCount + terminalCount)) * 100 : null;
  const endingSoonCount = collabRows.filter(
    (c) => ONGOING_STAGES.has(c.stage) && c.deadline && new Date(c.deadline) >= new Date() && new Date(c.deadline) <= weekFromNow,
  ).length;

  const credits = (walletTx ?? []).filter((t) => t.direction === "credit");
  const earningsThisMonth = credits.reduce((s, t) => s + Number(t.amount), 0);
  const earningsLastMonth = (walletTxLastMonth ?? []).filter((t) => t.direction === "credit").reduce((s, t) => s + Number(t.amount), 0);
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

  const socialRows = socialAccounts ?? [];
  const totalFollowers = socialRows.reduce((s, a) => s + (a.followers ?? 0), 0);
  const avgEngagement = socialRows.length > 0 ? socialRows.reduce((s, a) => s + Number(a.engagement ?? 0), 0) / socialRows.length : 0;

  // Ongoing collaborations (accepted, not yet completed/declined) drive the
  // dashboard's action list — deliberately broader than ACTIVE_STAGES above,
  // which only counts the content-production sub-stages for the stat tile.
  const ongoing = collabRows.filter((c) => ONGOING_STAGES.has(c.stage)).slice(0, 4);
  const deliverableByCollab = new Map<string, DeliverableRow>();
  for (const d of deliverables ?? []) {
    const existing = deliverableByCollab.get(d.collaboration_id);
    if (!existing || (d.due_date && (!existing.due_date || d.due_date < existing.due_date))) {
      if (!["approved", "rejected"].includes(d.status)) deliverableByCollab.set(d.collaboration_id, d);
    }
  }

  const campaignIds = ongoing.map((c) => c.campaign_id).filter((id): id is string => !!id);
  const { data: campaignRows } = campaignIds.length
    ? await supabase.from("campaigns").select("id, title").in("id", campaignIds)
    : { data: [] as { id: string; title: string }[] };
  const campaignTitleById = new Map((campaignRows ?? []).map((c) => [c.id, c.title]));

  const brandIds = Array.from(new Set(ongoing.map((c) => c.brand_id)));
  const brandById = await getPublicProfilesByIds(brandIds);

  const activeCampaignCards: ActiveCampaignCard[] = ongoing.map((c) => {
    const brand = brandById.get(c.brand_id);
    const brandName = brand?.business_name || brand?.full_name || "A brand";
    const title = c.campaign_id ? campaignTitleById.get(c.campaign_id) ?? "Collaboration" : `Collaboration with ${brandName}`;
    const dueDeliverable = deliverableByCollab.get(c.id);

    let badgeLabel = "In Progress";
    let badgeTone: ActiveCampaignCard["badgeTone"] = "info";
    let ctaLabel = "View Details";

    if (dueDeliverable?.status === "pending") {
      badgeLabel = "Deliverable Pending";
      badgeTone = "gold";
      ctaLabel = "Upload Deliverable";
    } else if (dueDeliverable?.status === "revision_requested") {
      badgeLabel = "Revision Needed";
      badgeTone = "warning";
      ctaLabel = "Upload Deliverable";
    } else if (dueDeliverable?.status === "submitted" || dueDeliverable?.status === "under_review") {
      badgeLabel = "Brand Reviewing";
      badgeTone = "info";
    } else if (c.stage === "agreement" || c.stage === "negotiation") {
      badgeLabel = "Agreement Pending";
      badgeTone = "warning";
    }

    const subText = c.deadline
      ? `${Math.max(0, Math.ceil((new Date(c.deadline).getTime() - Date.now()) / 86_400_000))} days remaining`
      : "No deadline set";

    return {
      id: c.id,
      title,
      brandName,
      badgeLabel,
      badgeTone,
      subText,
      ctaLabel,
      ctaHref: ctaLabel === "Upload Deliverable" ? `/creator/collaborations/${c.id}/submit` : `/creator/collaborations/${c.id}`,
    };
  });

  const recentActivity = (notifications ?? []).map((n) => ({
    id: n.id,
    category: n.category,
    title: n.title,
    sub: n.sub,
    createdAt: n.created_at,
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
    earningsLastMonth,
    earningsSegments,
    avgRating,
    ratingCount,
    pendingActions,
    upcomingMeetings,
    profileCompletionPct,
    totalFollowers,
    avgEngagement,
    completedCount,
    successRatePct,
    endingSoonCount,
    activeCampaignCards,
    recentActivity,
  };
}
