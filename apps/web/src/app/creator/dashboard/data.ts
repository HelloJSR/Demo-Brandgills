import { createClient } from "@/lib/supabase/server";
import { buildCreatorChecklist } from "@/lib/creator-checklist";
import { getPublicProfilesByIds } from "@/lib/collaboration-data";
import { parseDeliverableTypes } from "@/lib/deliverables";
import { fmtCurrencyLocalized } from "@/lib/currency";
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
  brandAvatarUrl: string | null;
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

export async function getCreatorDashboardData(profileId: string, country: string | null): Promise<DashboardData> {
  const supabase = await createClient();
  const startOfMonth = new Date();
  startOfMonth.setDate(1);
  startOfMonth.setHours(0, 0, 0, 0);
  const startOfLastMonth = new Date(startOfMonth);
  startOfLastMonth.setMonth(startOfLastMonth.getMonth() - 1);
  const today = new Date().toISOString().slice(0, 10);
  const weekFromNow = new Date();
  weekFromNow.setDate(weekFromNow.getDate() + 7);

  // Single round-trip: the 10 independent reads this page needs are bundled
  // server-side into one RPC (see supabase/migrations/0015_dashboard_bundle_rpc.sql)
  // instead of firing 10 separate PostgREST requests. SECURITY INVOKER, so
  // RLS applies exactly as it did per-table before.
  const { data: bundle, error: bundleError } = await supabase.rpc("get_creator_dashboard_bundle", {
    p_profile_id: profileId,
    p_start_of_month: startOfMonth.toISOString(),
    p_start_of_last_month: startOfLastMonth.toISOString(),
    p_today: today,
  });
  if (bundleError) throw bundleError;

  const creatorProfile = (bundle?.creatorProfile ?? null) as CreatorProfile | null;
  const socialAccounts = (bundle?.socialAccounts ?? []) as { platform: string; followers: number; engagement: number; connected: boolean }[];
  const portfolioCount = (bundle?.portfolioCount ?? 0) as number;
  const servicesCount = (bundle?.servicesCount ?? 0) as number;
  const collaborations = (bundle?.collaborations ?? []) as {
    id: string;
    campaign_id: string | null;
    brand_id: string;
    stage: CollabStage;
    amount: number;
    deadline: string | null;
  }[];
  const walletTx = (bundle?.walletTx ?? []) as { type: string; amount: number; direction: string }[];
  const walletTxLastMonth = (bundle?.walletTxLastMonth ?? []) as { amount: number; direction: string }[];
  const reviews = (bundle?.reviews ?? []) as { rating: number }[];
  const calendarEvents = (bundle?.calendarEvents ?? []) as { event_date: string; title: string; event_type: string }[];
  const notifications = (bundle?.notifications ?? []) as {
    id: string;
    category: string;
    title: string;
    sub: string | null;
    created_at: string;
  }[];

  const collabRows = collaborations ?? [];
  const collabIds = collabRows.map((c) => c.id);

  // Both only depend on collabRows (already in hand), so they overlap
  // instead of adding two more sequential round-trips.
  const ongoing = collabRows.filter((c) => ONGOING_STAGES.has(c.stage)).slice(0, 4);
  const campaignIds = ongoing.map((c) => c.campaign_id).filter((id): id is string => !!id);
  const brandIds = Array.from(new Set(ongoing.map((c) => c.brand_id)));

  const [{ data: deliverables }, { data: campaignRows }, brandById, { data: agreements }] = await Promise.all([
    collabIds.length
      ? supabase.from("deliverables").select("id, type, status, due_date, collaboration_id").in("collaboration_id", collabIds)
      : Promise.resolve({ data: [] as DeliverableRow[] }),
    campaignIds.length
      ? supabase.from("campaigns").select("id, title").in("id", campaignIds)
      : Promise.resolve({ data: [] as { id: string; title: string }[] }),
    getPublicProfilesByIds(brandIds),
    collabIds.length
      ? supabase.from("agreements").select("collaboration_id, deliverables_text").in("collaboration_id", collabIds)
      : Promise.resolve({ data: [] as { collaboration_id: string; deliverables_text: string | null }[] }),
  ]);
  const deliverablesTextByCollab = new Map((agreements ?? []).map((a) => [a.collaboration_id, a.deliverables_text]));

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
    valueLabel: fmtCurrencyLocalized(value, country),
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
  const deliverableByCollab = new Map<string, DeliverableRow>();
  const deliverablesByCollabAll = new Map<string, DeliverableRow[]>();
  for (const d of deliverables ?? []) {
    const existing = deliverableByCollab.get(d.collaboration_id);
    if (!existing || (d.due_date && (!existing.due_date || d.due_date < existing.due_date))) {
      if (!["approved", "rejected"].includes(d.status)) deliverableByCollab.set(d.collaboration_id, d);
    }
    deliverablesByCollabAll.set(d.collaboration_id, [...(deliverablesByCollabAll.get(d.collaboration_id) ?? []), d]);
  }

  const campaignTitleById = new Map((campaignRows ?? []).map((c) => [c.id, c.title]));

  const activeCampaignCards: ActiveCampaignCard[] = ongoing.map((c) => {
    const brand = brandById.get(c.brand_id);
    const brandName = brand?.business_name || brand?.full_name || "A brand";
    const title = c.campaign_id ? campaignTitleById.get(c.campaign_id) ?? "Collaboration" : `Collaboration with ${brandName}`;
    const dueDeliverable = deliverableByCollab.get(c.id);

    // One deliverable being approved doesn't mean the collaboration has
    // nothing left to submit — check the agreement's full required list, not
    // just whichever single row deliverableByCollab happened to pick, so a
    // brand approving deliverable 1 of 3 doesn't quietly drop this card back
    // to a generic "In Progress" with no action.
    const expectedTypes = parseDeliverableTypes(deliverablesTextByCollab.get(c.id) ?? null);
    const submittedTypes = new Set((deliverablesByCollabAll.get(c.id) ?? []).map((d) => d.type));
    const stillOwed = expectedTypes.filter((t) => !submittedTypes.has(t));

    let badgeLabel = "In Progress";
    let badgeTone: ActiveCampaignCard["badgeTone"] = "info";
    let ctaLabel = "View Details";

    if (dueDeliverable?.status === "revision_requested") {
      badgeLabel = "Revision Needed";
      badgeTone = "warning";
      ctaLabel = "Upload Deliverable";
    } else if (dueDeliverable?.status === "pending" || stillOwed.length > 0) {
      badgeLabel = "Deliverable Pending";
      badgeTone = "gold";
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
      brandAvatarUrl: brand?.avatarUrl ?? null,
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

  // Same checklist as Find Collaborations, so the two percentages always agree.
  const profileCompletionPct = buildCreatorChecklist({
    avatarUrl: creatorProfile?.avatar_url,
    bio: creatorProfile?.bio,
    categories: creatorProfile?.categories,
    location: creatorProfile?.location,
    priceFrom: creatorProfile?.price_from,
    socials: socialAccounts?.length ?? 0,
    portfolio: portfolioCount ?? 0,
    services: servicesCount ?? 0,
  }).pct;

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
