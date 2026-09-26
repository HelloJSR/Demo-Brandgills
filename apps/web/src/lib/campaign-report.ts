import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getPublicProfilesByIds } from "@/lib/collaboration-data";

// Per-campaign performance report for the brand: funnel (applications →
// hires → content), spend, and the reach the hired creators bring.

const LIVE_STAGES = new Set(["agreement", "scheduling", "escrow_funded", "content_creation", "content_submission", "review", "revision", "approval", "payment"]);
const DONE_STAGES = new Set(["completion", "rating"]);

export interface ReportCreatorRow {
  collaborationId: string;
  creatorId: string;
  name: string;
  username: string | null;
  avatarUrl: string | null;
  stage: string;
  platform: string | null;
  amount: number;
  followers: number;
  engagement: number | null;
  deliverablesTotal: number;
  deliverablesApproved: number;
  contentLinks: string[];
}

export interface CampaignReport {
  applications: { total: number; selected: number; rejected: number; pending: number };
  hires: { total: number; live: number; completed: number; cancelled: number };
  deliverables: { total: number; approved: number; inReview: number; revision: number; overdue: number };
  spend: { committed: number; paid: number };
  reach: { followers: number; estEngagements: number; avgEngagement: number | null };
  costPerThousand: number | null;
  costPerEngagement: number | null;
  onTimeRate: number | null;
  creators: ReportCreatorRow[];
}

export async function getCampaignReport(campaignId: string, brandId: string): Promise<CampaignReport> {
  const supabase = await createClient();
  const [{ data: apps }, { data: collabs }] = await Promise.all([
    supabase.from("campaign_applications").select("status").eq("campaign_id", campaignId),
    supabase.from("collaborations").select("id, creator_id, stage, amount, platform").eq("campaign_id", campaignId).eq("brand_id", brandId),
  ]);
  const hired = (collabs ?? []).filter((c) => c.stage !== "declined" && c.stage !== "invitation" && c.stage !== "application");
  const collabIds = hired.map((c) => c.id);
  const creatorIds = [...new Set(hired.map((c) => c.creator_id))];

  const [{ data: deliverables }, { data: socials }, profiles] = await Promise.all([
    collabIds.length
      ? supabase.from("deliverables").select("collaboration_id, status, due_date, submission_url, updated_at").in("collaboration_id", collabIds)
      : Promise.resolve({ data: [] as { collaboration_id: string; status: string; due_date: string | null; submission_url: string | null; updated_at: string }[] }),
    // Service role: follower counts of creators this brand has hired, even if a profile is private.
    creatorIds.length ? createAdminClient().from("social_accounts").select("creator_id, platform, followers, engagement").in("creator_id", creatorIds) : Promise.resolve({ data: [] }),
    getPublicProfilesByIds(creatorIds),
  ]);

  const today = new Date().toISOString().slice(0, 10);
  const dl = deliverables ?? [];
  const approvedDl = dl.filter((d) => d.status === "approved");
  const onTime = approvedDl.filter((d) => !d.due_date || d.updated_at.slice(0, 10) <= d.due_date).length;

  const creators: ReportCreatorRow[] = hired.map((c) => {
    const p = profiles.get(c.creator_id);
    const accounts = (socials ?? []).filter((s) => s.creator_id === c.creator_id);
    // The collaboration's platform when set; otherwise all the creator's channels.
    const relevant = c.platform ? accounts.filter((s) => s.platform.toLowerCase() === c.platform!.toLowerCase()) : accounts;
    const use = relevant.length ? relevant : accounts;
    const followers = use.reduce((s, a) => s + Number(a.followers ?? 0), 0);
    const engagement = followers > 0 ? use.reduce((s, a) => s + Number(a.followers ?? 0) * Number(a.engagement ?? 0), 0) / followers : null;
    const mine = dl.filter((d) => d.collaboration_id === c.id);
    return {
      collaborationId: c.id,
      creatorId: c.creator_id,
      name: p?.full_name || p?.username || "Creator",
      username: p?.username ?? null,
      avatarUrl: p?.avatarUrl ?? null,
      stage: c.stage,
      platform: c.platform,
      amount: Number(c.amount ?? 0),
      followers,
      engagement,
      deliverablesTotal: mine.length,
      deliverablesApproved: mine.filter((d) => d.status === "approved").length,
      contentLinks: mine.filter((d) => d.status === "approved" && d.submission_url).map((d) => d.submission_url!),
    };
  });

  const active = creators.filter((c) => c.stage !== "cancelled");
  const committed = active.reduce((s, c) => s + c.amount, 0);
  const paid = active.filter((c) => DONE_STAGES.has(c.stage)).reduce((s, c) => s + c.amount, 0);
  const followers = active.reduce((s, c) => s + c.followers, 0);
  const estEngagements = Math.round(active.reduce((s, c) => s + (c.followers * (c.engagement ?? 0)) / 100, 0));
  const a = apps ?? [];

  return {
    applications: {
      total: a.length,
      selected: a.filter((x) => x.status === "selected").length,
      rejected: a.filter((x) => x.status === "rejected").length,
      pending: a.filter((x) => x.status === "applied" || x.status === "under_review").length,
    },
    hires: {
      total: active.length,
      live: active.filter((c) => LIVE_STAGES.has(c.stage)).length,
      completed: active.filter((c) => DONE_STAGES.has(c.stage)).length,
      cancelled: creators.length - active.length,
    },
    deliverables: {
      total: dl.length,
      approved: approvedDl.length,
      inReview: dl.filter((d) => d.status === "submitted" || d.status === "under_review").length,
      revision: dl.filter((d) => d.status === "revision_requested").length,
      overdue: dl.filter((d) => d.due_date && d.due_date < today && d.status !== "approved" && d.status !== "rejected").length,
    },
    spend: { committed, paid },
    reach: { followers, estEngagements, avgEngagement: followers > 0 ? (estEngagements / followers) * 100 : null },
    costPerThousand: followers > 0 && committed > 0 ? committed / (followers / 1000) : null,
    costPerEngagement: estEngagements > 0 && committed > 0 ? committed / estEngagements : null,
    onTimeRate: approvedDl.length ? Math.round((onTime / approvedDl.length) * 100) : null,
    creators: creators.sort((x, y) => y.followers - x.followers),
  };
}
