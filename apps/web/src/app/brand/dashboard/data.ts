import { createClient } from "@/lib/supabase/server";
import { getPublicProfilesByIds } from "@/lib/collaboration-data";
import { getBrandCampaigns, summarizeCampaigns, type CampaignMetrics, type CampaignBrief } from "@/lib/campaign-data";
import { COLLAB_STAGE_LABEL, type CollabStage } from "@brandgills/shared";

export interface ActiveCollabCard {
  id: string;
  creatorName: string;
  creatorAvatarUrl: string | null;
  campaignTitle: string;
  amount: number;
  badgeLabel: string;
  badgeTone: "gold" | "info" | "warning" | "success";
  subText: string;
  ctaLabel: string;
  ctaHref: string;
}

export interface BrandDashboardData {
  brandName: string;
  logoUrl: string | null;
  tagline: string | null;
  category: string | null;
  website: string | null;
  profileCompletionPct: number;
  active: number;
  pendingInvitations: number;
  completed: number;
  totalCommitted: number;
  campaignMetrics: CampaignMetrics;
  recentCampaigns: CampaignBrief[];
  activeCollabCards: ActiveCollabCard[];
  recentActivity: { id: string; category: string; title: string; sub: string | null; createdAt: string }[];
  upcomingEvents: { date: string; title: string; type: string }[];
  applicationResponseRatePct: number | null;
  successRatePct: number | null;
}

const ONGOING_STAGES = new Set([
  "invitation",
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

// The stages worth calling out with a highlighted (gold) CTA — the ones
// where the brand, not the creator, is the one holding things up.
const ACTION_STAGE_META: Partial<Record<CollabStage, { badgeLabel: string; ctaLabel: string; ctaSuffix: string }>> = {
  agreement: { badgeLabel: "Agreement Pending", ctaLabel: "Review Agreement", ctaSuffix: "" },
  scheduling: { badgeLabel: "Escrow Pending", ctaLabel: "Fund Escrow", ctaSuffix: "" },
  content_submission: { badgeLabel: "Review Needed", ctaLabel: "Review Submission", ctaSuffix: "/review" },
  review: { badgeLabel: "Review Needed", ctaLabel: "Review Submission", ctaSuffix: "/review" },
  approval: { badgeLabel: "Ready for Payout", ctaLabel: "Release Payout", ctaSuffix: "" },
};

export async function getBrandDashboardData(profileId: string): Promise<BrandDashboardData> {
  const supabase = await createClient();

  const [{ data: profile }, { data: brandProfile }, { data: collabs }, campaigns, { data: notifications }, { data: calendarEvents }] =
    await Promise.all([
      supabase.from("profiles").select("business_name, full_name, category").eq("id", profileId).single(),
      supabase.from("brand_profiles").select("logo_url, tagline, description, website").eq("profile_id", profileId).maybeSingle(),
      supabase
        .from("collaborations")
        .select("id, campaign_id, creator_id, stage, amount, deadline, platform, created_at")
        .eq("brand_id", profileId)
        .order("created_at", { ascending: false }),
      getBrandCampaigns(profileId),
      supabase.from("notifications").select("id, category, title, sub, created_at").eq("profile_id", profileId).order("created_at", { ascending: false }).limit(6),
      supabase
        .from("calendar_events")
        .select("event_date, title, event_type")
        .eq("profile_id", profileId)
        .gte("event_date", new Date().toISOString().slice(0, 10))
        .order("event_date", { ascending: true })
        .limit(4),
    ]);

  const rows = collabs ?? [];
  const active = rows.filter((c) => !COMPLETED_STAGES.has(c.stage) && !TERMINAL_STAGES.has(c.stage)).length;
  const pendingInvitations = rows.filter((c) => c.stage === "invitation").length;
  const completed = rows.filter((c) => COMPLETED_STAGES.has(c.stage)).length;
  const terminalCount = rows.filter((c) => TERMINAL_STAGES.has(c.stage)).length;
  const totalCommitted = rows.filter((c) => !TERMINAL_STAGES.has(c.stage)).reduce((s, c) => s + Number(c.amount ?? 0), 0);
  const successRatePct = completed + terminalCount > 0 ? (completed / (completed + terminalCount)) * 100 : null;

  const campaignMetrics = summarizeCampaigns(campaigns);
  const recentCampaigns = campaigns.slice(0, 3);

  const campaignIds = campaigns.map((c) => c.id);
  const { data: applications } = campaignIds.length
    ? await supabase.from("campaign_applications").select("status").in("campaign_id", campaignIds)
    : { data: [] as { status: string }[] };
  const reviewedApplications = (applications ?? []).filter((a) => a.status !== "applied" && a.status !== "under_review").length;
  const applicationResponseRatePct = (applications ?? []).length > 0 ? (reviewedApplications / (applications ?? []).length) * 100 : null;

  const ongoing = rows.filter((c) => ONGOING_STAGES.has(c.stage)).slice(0, 6);
  const creatorIds = Array.from(new Set(ongoing.map((c) => c.creator_id)));
  const creatorById = await getPublicProfilesByIds(creatorIds);
  const campaignTitleById = new Map(campaigns.map((c) => [c.id, c.title]));

  const activeCollabCards: ActiveCollabCard[] = ongoing.map((c) => {
    const creator = creatorById.get(c.creator_id);
    const creatorName = creator?.full_name || creator?.username || "Creator";
    const campaignTitle = c.campaign_id ? (campaignTitleById.get(c.campaign_id) ?? "Collaboration") : `Direct invite · ${c.platform ?? "No platform"}`;
    const actionMeta = ACTION_STAGE_META[c.stage as CollabStage];
    const subText = c.deadline
      ? `${Math.max(0, Math.ceil((new Date(c.deadline).getTime() - Date.now()) / 86_400_000))} days remaining`
      : "No deadline set";

    return {
      id: c.id,
      creatorName,
      creatorAvatarUrl: creator?.avatarUrl ?? null,
      campaignTitle,
      amount: Number(c.amount ?? 0),
      badgeLabel: actionMeta?.badgeLabel ?? COLLAB_STAGE_LABEL[c.stage as CollabStage] ?? "In Progress",
      badgeTone: actionMeta ? "gold" : c.stage === "invitation" ? "warning" : c.stage === "completion" ? "success" : "info",
      subText,
      ctaLabel: actionMeta?.ctaLabel ?? "View Details",
      ctaHref: `/brand/collaborations/${c.id}${actionMeta?.ctaSuffix ?? ""}`,
    };
  });

  const brandName = profile?.business_name || profile?.full_name || "Your Brand";
  const filledFields = [profile?.business_name, profile?.category, brandProfile?.logo_url, brandProfile?.description, brandProfile?.website].filter(
    Boolean,
  ).length;
  const profileCompletionPct = (filledFields / 5) * 100;

  return {
    brandName,
    logoUrl: brandProfile?.logo_url ?? null,
    tagline: brandProfile?.tagline ?? null,
    category: profile?.category ?? null,
    website: brandProfile?.website ?? null,
    profileCompletionPct,
    active,
    pendingInvitations,
    completed,
    totalCommitted,
    campaignMetrics,
    recentCampaigns,
    activeCollabCards,
    recentActivity: (notifications ?? []).map((n) => ({ id: n.id, category: n.category, title: n.title, sub: n.sub, createdAt: n.created_at })),
    upcomingEvents: (calendarEvents ?? []).map((e) => ({
      date: new Date(e.event_date).toLocaleDateString("en-IN", { day: "2-digit", month: "short" }),
      title: e.title,
      type: e.event_type,
    })),
    applicationResponseRatePct,
    successRatePct,
  };
}
