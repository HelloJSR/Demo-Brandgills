import { createClient } from "@/lib/supabase/server";
import { getPublicProfilesByIds } from "@/lib/collaboration-data";
import { COLLAB_STAGE_SEQUENCE, COLLAB_STAGE_LABEL, CONTENT_FORMAT_FIELDS, type CollabStage, type CampaignSchedule, type VisitSlot } from "@brandgills/shared";
import { readSchedule, readVisitSlots } from "@/lib/campaign-schedule";
import { buildKickoff, KICKOFF_SELECT, type KickoffCampaign, type KickoffRow, type KickoffState } from "@/lib/kickoff";
import { loadAgreementLayout } from "@/lib/agreement-layout";
import type { AgreementTemplate } from "@brandgills/shared";
import type { ChatOffer, ChatFile } from "@/lib/actions/collaboration";
import { hideContacts, hideLayoutContacts } from "@/lib/agreement-template";
import { followerTierLabels } from "@/lib/follower-tiers";
import { getFollowerTiers } from "@/lib/follower-tiers-server";

// Mirrors the summary applications.ts builds when auto-composing an
// agreement from a campaign brief — reused here so "Make an Offer" can
// default to the same readable deliverables text instead of a blank field.
export function summarizeContentRequirements(deliverables: string[], contentRequirements: { format: string; [key: string]: string }[]): string {
  if (contentRequirements.length > 0) {
    return contentRequirements
      .map((req) => {
        const fields = CONTENT_FORMAT_FIELDS[req.format as keyof typeof CONTENT_FORMAT_FIELDS] ?? [];
        const details = fields.map((f) => `${f.label}: ${req[f.key] ?? f.defaultValue}`).join(", ");
        return details ? `${req.format} (${details})` : req.format;
      })
      .join("; ");
  }
  return deliverables.join(", ");
}

export interface ChatConversation {
  collaborationId: string;
  threadId: string | null;
  otherPartyId: string;
  otherPartyName: string;
  otherPartyCategory: string | null;
  otherPartyAvatarUrl: string | null;
  campaignTitle: string | null;
  stage: CollabStage;
  lastMessage: string | null;
  lastMessageAt: string | null;
  /** The newest message is from the other party and arrived after the
   *  viewer's own last-read timestamp for this thread. */
  unread: boolean;
}

export interface ChatStats {
  activeConversations: number;
  openCollaborations: number;
  avgResponseMinutes: number | null;
}

const TERMINAL_STAGES = new Set(["declined", "cancelled", "completion", "rating"]);

export async function getChatConversations(viewerId: string, viewerRole: "creator" | "brand"): Promise<{ conversations: ChatConversation[]; stats: ChatStats }> {
  const supabase = await createClient();
  const isBrand = viewerRole === "brand";

  const { data: collabs } = await supabase
    .from("collaborations")
    .select("id, campaign_id, brand_id, creator_id, stage")
    .eq(isBrand ? "brand_id" : "creator_id", viewerId)
    .order("created_at", { ascending: false });

  const rows = collabs ?? [];
  const collabIds = rows.map((c) => c.id);

  const [{ data: threads }, otherPartyById, { data: campaignRows }] = await Promise.all([
    collabIds.length
      ? supabase.from("chat_threads").select("id, collaboration_id, brand_last_read_at, creator_last_read_at").in("collaboration_id", collabIds)
      : Promise.resolve({ data: [] as { id: string; collaboration_id: string; brand_last_read_at: string | null; creator_last_read_at: string | null }[] }),
    getPublicProfilesByIds(Array.from(new Set(rows.map((c) => (isBrand ? c.creator_id : c.brand_id))))),
    (async () => {
      const campaignIds = rows.map((c) => c.campaign_id).filter((id): id is string => !!id);
      if (!campaignIds.length) return { data: [] as { id: string; title: string }[] };
      return supabase.from("campaigns").select("id, title").in("id", campaignIds);
    })(),
  ]);

  const campaignTitleById = new Map((campaignRows ?? []).map((c) => [c.id, c.title]));
  const threadRows = threads ?? [];
  const threadByCollab = new Map(threadRows.map((t) => [t.collaboration_id, t]));
  const threadIds = threadRows.map((t) => t.id);

  const { data: lastMessages } = threadIds.length
    ? await supabase
        .from("chat_messages")
        .select("thread_id, body, created_at, sender_id, deleted_at")
        .in("thread_id", threadIds)
        .order("created_at", { ascending: false })
    : { data: [] as { thread_id: string; body: string | null; created_at: string; sender_id: string | null; deleted_at: string | null }[] };

  const lastByThread = new Map<string, { body: string | null; created_at: string; sender_id: string | null }>();
  for (const m of lastMessages ?? []) {
    if (!lastByThread.has(m.thread_id)) {
      lastByThread.set(m.thread_id, { body: m.deleted_at ? "This message was deleted" : m.body, created_at: m.created_at, sender_id: m.sender_id });
    }
  }

  const conversations: ChatConversation[] = rows.map((c) => {
    const otherPartyId = isBrand ? c.creator_id : c.brand_id;
    const otherParty = otherPartyById.get(otherPartyId);
    const thread = threadByCollab.get(c.id) ?? null;
    const last = thread ? lastByThread.get(thread.id) : undefined;
    const myLastReadAt = thread ? (isBrand ? thread.brand_last_read_at : thread.creator_last_read_at) : null;
    const unread = !!last && last.sender_id !== null && last.sender_id !== viewerId && (!myLastReadAt || last.created_at > myLastReadAt);
    return {
      collaborationId: c.id,
      threadId: thread?.id ?? null,
      otherPartyId,
      otherPartyName: otherParty?.business_name || otherParty?.full_name || (isBrand ? "Creator" : "A brand"),
      otherPartyCategory: otherParty?.category ?? null,
      otherPartyAvatarUrl: otherParty?.avatarUrl ?? null,
      campaignTitle: c.campaign_id ? campaignTitleById.get(c.campaign_id) ?? null : null,
      stage: c.stage as CollabStage,
      lastMessage: last?.body ?? null,
      lastMessageAt: last?.created_at ?? null,
      unread,
    };
  });

  conversations.sort((a, b) => {
    if (!a.lastMessageAt && !b.lastMessageAt) return 0;
    if (!a.lastMessageAt) return 1;
    if (!b.lastMessageAt) return -1;
    return b.lastMessageAt.localeCompare(a.lastMessageAt);
  });

  // Real average response time: for consecutive messages within a thread
  // where the sender changes, measure the gap and average it — no mock data.
  let gapSum = 0;
  let gapCount = 0;
  if (threadIds.length) {
    const { data: allMessages } = await supabase
      .from("chat_messages")
      .select("thread_id, sender_id, created_at")
      .in("thread_id", threadIds)
      .order("created_at", { ascending: true });
    const byThread = new Map<string, { sender_id: string | null; created_at: string }[]>();
    for (const m of allMessages ?? []) {
      const arr = byThread.get(m.thread_id) ?? [];
      arr.push(m);
      byThread.set(m.thread_id, arr);
    }
    for (const msgs of byThread.values()) {
      for (let i = 1; i < msgs.length; i++) {
        if (msgs[i].sender_id !== msgs[i - 1].sender_id) {
          const gapMin = (new Date(msgs[i].created_at).getTime() - new Date(msgs[i - 1].created_at).getTime()) / 60_000;
          if (gapMin >= 0 && gapMin < 60 * 24 * 3) {
            gapSum += gapMin;
            gapCount++;
          }
        }
      }
    }
  }

  const stats: ChatStats = {
    activeConversations: conversations.length,
    openCollaborations: conversations.filter((c) => !TERMINAL_STAGES.has(c.stage)).length,
    avgResponseMinutes: gapCount > 0 ? Math.round(gapSum / gapCount) : null,
  };

  return { conversations, stats };
}

/** Lightweight count for the sidebar nav badge — how many of the viewer's
 *  threads have a newest message from the OTHER party that arrived after
 *  the viewer's own last-read timestamp for that thread. Deliberately a
 *  separate leaner query rather than reusing getChatConversations, since
 *  this runs on every page load (it lives in the root layout). */
export async function getUnreadChatCount(viewerId: string, viewerRole: "creator" | "brand"): Promise<number> {
  const supabase = await createClient();
  const isBrand = viewerRole === "brand";

  // Runs on every page (sidebar badge), so it's kept to two round-trips:
  // threads carry brand_id/creator_id themselves, and only messages newer
  // than the oldest read mark can make a thread unread.
  const { data: threads } = await supabase
    .from("chat_threads")
    .select("id, brand_last_read_at, creator_last_read_at")
    .eq(isBrand ? "brand_id" : "creator_id", viewerId)
    .not("collaboration_id", "is", null);
  const threadRows = threads ?? [];
  if (!threadRows.length) return 0;
  const threadIds = threadRows.map((t) => t.id);
  const readMarks = threadRows.map((t) => (isBrand ? t.brand_last_read_at : t.creator_last_read_at));
  const oldestRead = readMarks.every(Boolean) ? (readMarks as string[]).sort()[0] : null;

  let msgQuery = supabase
    .from("chat_messages")
    .select("thread_id, sender_id, created_at")
    .in("thread_id", threadIds)
    .order("created_at", { ascending: false })
    .limit(2000);
  if (oldestRead) msgQuery = msgQuery.gt("created_at", oldestRead);
  const { data: lastMessages } = await msgQuery;

  const latestByThread = new Map<string, { sender_id: string | null; created_at: string }>();
  for (const m of lastMessages ?? []) {
    if (!latestByThread.has(m.thread_id)) latestByThread.set(m.thread_id, m);
  }

  let unread = 0;
  for (const t of threadRows) {
    const last = latestByThread.get(t.id);
    if (!last || last.sender_id === viewerId) continue;
    const myLastReadAt = isBrand ? t.brand_last_read_at : t.creator_last_read_at;
    if (!myLastReadAt || last.created_at > myLastReadAt) unread++;
  }
  return unread;
}

export interface ChatReplyPreview {
  id: string;
  senderLabel: string;
  snippet: string;
}

export interface ChatMessageRow {
  id: string;
  sender_id: string | null;
  type: "text" | "offer" | "system" | "file" | "campaign_details" | "agreement";
  body: string | null;
  offer: ChatOffer | null;
  file: ChatFile | null;
  campaignSnapshot: ChatCampaignBrief | null;
  agreementId: string | null;
  created_at: string;
  deletedAt: string | null;
  replyTo: ChatReplyPreview | null;
}

function snippetForMessage(m: {
  type: string;
  body: string | null;
  offer: ChatOffer | null;
  file: ChatFile | null;
  campaign_snapshot?: ChatCampaignBrief | null;
  deleted_at: string | null;
}): string {
  if (m.deleted_at) return "This message was deleted";
  if (m.type === "offer" && m.offer) return `Offer: ${m.offer.deliverables}`;
  if (m.type === "agreement") return "Collaboration Agreement";
  if (m.type === "campaign_details" && m.campaign_snapshot) return `Campaign Details: ${m.campaign_snapshot.title}`;
  if (m.type === "file" && m.file) {
    if (m.file.type?.startsWith("audio/")) return "Voice message";
    if (m.file.type?.startsWith("image/")) return "Photo";
    return m.file.name;
  }
  return m.body ?? "";
}

export interface ChatCampaignBrief {
  title: string;
  category: string | null;
  budget: number | null;
  creatorSlots: number;
  platforms: string[];
  followerTier: string | null;
  executionMode: string | null;
  location: string | null;
  deliverablesSummary: string | null;
  applicationDeadline: string | null;
  campaignType: string | null;
  /** Barter: what creators get instead of money. */
  barterOffer: string | null;
  // The full brief for the chat's "Campaign details" popup. Optional: campaign
  // snapshots already saved in older chat messages don't have them.
  description?: string | null;
  coverUrl?: string | null;
  startDate?: string | null;
  visitLocation?: string | null;
  visitDate?: string | null;
  visitTime?: string | null;
  schedule?: CampaignSchedule | null;
  visitSlots?: VisitSlot[];
  contentRequirements?: { format: string; [key: string]: string }[];
  languages?: string[];
  minFollowers?: number | null;
  maxFollowers?: number | null;
  minEngagement?: number | null;
  audienceLocations?: string[];
}

export const CAMPAIGN_BRIEF_SELECT =
  "id, title, description, cover_url, category, budget, creator_slots, platforms, deliverables, content_requirements, follower_tier, execution_mode, location, visit_location, visit_date, visit_time, start_date, application_deadline, campaign_type, eligibility, end_date";

export function buildCampaignBrief(campaign: {
  title: string;
  category: string | null;
  budget: number | null;
  creator_slots: number;
  platforms: string[] | null;
  deliverables: string[] | null;
  content_requirements: { format: string; [key: string]: string }[] | null;
  follower_tier: string | null;
  execution_mode: string | null;
  location: string | null;
  application_deadline: string | null;
  campaign_type?: string | null;
  eligibility?: {
    barter_offer?: string;
    schedule?: unknown;
    visit_slots?: unknown;
    languages?: string[];
    min_followers?: number | null;
    max_followers?: number | null;
    min_engagement?: number | null;
    audience_locations?: string[];
  } | null;
  description?: string | null;
  cover_url?: string | null;
  start_date?: string | null;
  visit_location?: string | null;
  visit_date?: string | null;
  visit_time?: string | null;
}): ChatCampaignBrief {
  const e = campaign.eligibility ?? {};
  return {
    title: campaign.title,
    category: campaign.category,
    budget: campaign.budget,
    creatorSlots: campaign.creator_slots,
    platforms: campaign.platforms ?? [],
    followerTier: campaign.follower_tier,
    executionMode: campaign.execution_mode,
    location: campaign.location,
    deliverablesSummary: summarizeContentRequirements(campaign.deliverables ?? [], campaign.content_requirements ?? []) || null,
    applicationDeadline: campaign.application_deadline,
    campaignType: campaign.campaign_type ?? null,
    barterOffer: campaign.eligibility?.barter_offer ?? null,
    description: campaign.description ?? null,
    coverUrl: campaign.cover_url ?? null,
    startDate: campaign.start_date ?? null,
    visitLocation: campaign.visit_location ?? null,
    visitDate: campaign.visit_date ?? null,
    visitTime: campaign.visit_time ?? null,
    schedule: readSchedule(e.schedule),
    visitSlots: readVisitSlots(e.visit_slots),
    contentRequirements: campaign.content_requirements ?? [],
    languages: e.languages ?? [],
    minFollowers: e.min_followers ?? null,
    maxFollowers: e.max_followers ?? null,
    minEngagement: e.min_engagement ?? null,
    audienceLocations: e.audience_locations ?? [],
  };
}

export interface ChatAgreementSummary {
  id: string;
  amount: number;
  scopeOfWork: string | null;
  deliverablesText: string | null;
  paymentTerms: string | null;
  usageRights: string | null;
  additionalTerms: string | null;
  sentAt: string | null;
  signedBrandAt: string | null;
  signedCreatorAt: string | null;
  /** Admin → Agreement Templates: the sections this agreement is built from. */
  layout: AgreementTemplate;
}

export interface ChatThreadDetail {
  /** The chat_threads row id — null until a thread actually exists yet
   *  (e.g. before the first message/offer/file is sent). Used to scope
   *  the realtime subscription to just this conversation. */
  threadId: string | null;
  collaborationId: string;
  campaignId: string | null;
  brandId: string;
  otherPartyId: string;
  otherPartyName: string;
  otherPartyCategory: string | null;
  otherPartyAvatarUrl: string | null;
  campaignTitle: string | null;
  campaignCoverUrl: string | null;
  campaignBrief: ChatCampaignBrief | null;
  agreement: ChatAgreementSummary | null;
  stage: CollabStage;
  amount: number | null;
  deadline: string | null;
  /** When the OTHER party last had this thread open — a message the viewer
   *  sent is "seen" once its created_at falls at or before this, else just
   *  "delivered" (it exists) with no read confirmation yet. */
  otherPartyLastReadAt: string | null;
  messages: ChatMessageRow[];
  progressSteps: { label: string; done: boolean }[];
  sharedFiles: { label: string; url: string; sourceLabel: string }[];
  /** Visit day / product received: what starts the creator's delivery clock (null: none for this campaign). */
  kickoff: KickoffState | null;
}

const PROGRESS_LABELS: Partial<Record<CollabStage, string>> = {
  invitation: "Invitation sent",
  agreement: "Agreement signed",
  content_submission: "Content submitted",
  approval: "Content approved",
  payment: "Final payment",
};

export async function getChatThreadDetail(collaborationId: string, viewerId: string): Promise<ChatThreadDetail | null> {
  const supabase = await createClient();

  const { data: collab } = await supabase
    .from("collaborations")
    .select("id, campaign_id, brand_id, creator_id, stage, amount, deadline")
    .eq("id", collaborationId)
    .maybeSingle();
  if (!collab || (collab.brand_id !== viewerId && collab.creator_id !== viewerId)) return null;

  const isBrandViewer = collab.brand_id === viewerId;
  const otherPartyId = isBrandViewer ? collab.creator_id : collab.brand_id;

  const [{ data: thread }, otherPartyById, { data: campaign }, { data: deliverables }, { data: agreementRow }, kickoffRow] = await Promise.all([
    supabase
      .from("chat_threads")
      .select("id, brand_last_read_at, creator_last_read_at")
      .eq("collaboration_id", collaborationId)
      .maybeSingle(),
    getPublicProfilesByIds([otherPartyId]),
    collab.campaign_id
      ? supabase.from("campaigns").select(CAMPAIGN_BRIEF_SELECT).eq("id", collab.campaign_id).maybeSingle()
      : Promise.resolve({ data: null }),
    supabase
      .from("deliverables")
      .select("id, type, submission_url, created_at")
      .eq("collaboration_id", collaborationId)
      .not("submission_url", "is", null)
      .order("created_at", { ascending: false }),
    supabase
      .from("agreements")
      .select("id, amount, scope_of_work, deliverables_text, payment_terms, usage_rights, additional_terms, sent_at, signed_brand_at, signed_creator_at")
      .eq("collaboration_id", collaborationId)
      .maybeSingle(),
    // Separate, so the chat still opens before migration 0106 has been run.
    supabase.from("collaborations").select(KICKOFF_SELECT).eq("id", collaborationId).maybeSingle(),
  ]);

  const otherParty = otherPartyById.get(otherPartyId);
  const otherPartyLastReadAt = thread ? (isBrandViewer ? thread.creator_last_read_at : thread.brand_last_read_at) : null;

  let messages: ChatMessageRow[] = [];
  if (thread) {
    // The viewer is looking at this thread right now — mark it read on
    // their side so the OTHER party's sent messages show a "seen" tick
    // next time they load the thread.
    await supabase
      .from("chat_threads")
      .update({ [isBrandViewer ? "brand_last_read_at" : "creator_last_read_at"]: new Date().toISOString() })
      .eq("id", thread.id);

    const { data } = await supabase
      .from("chat_messages")
      .select("id, sender_id, type, body, offer, file, campaign_snapshot, agreement_id, created_at, reply_to_id, deleted_at")
      .eq("thread_id", thread.id)
      .order("created_at", { ascending: true });
    const rows = data ?? [];

    const replyIds = Array.from(new Set(rows.map((r) => r.reply_to_id).filter((id): id is string => !!id)));
    let repliedToById = new Map<
      string,
      { sender_id: string | null; type: string; body: string | null; offer: ChatOffer | null; file: ChatFile | null; campaign_snapshot: ChatCampaignBrief | null; deleted_at: string | null }
    >();
    if (replyIds.length) {
      const { data: targets } = await supabase.from("chat_messages").select("id, sender_id, type, body, offer, file, campaign_snapshot, deleted_at").in("id", replyIds);
      repliedToById = new Map((targets ?? []).map((t) => [t.id, t]));
    }

    messages = rows.map((r) => {
      const target = r.reply_to_id ? repliedToById.get(r.reply_to_id) : undefined;
      const replyTo: ChatReplyPreview | null =
        target && r.reply_to_id
          ? {
              id: r.reply_to_id,
              senderLabel: target.sender_id === viewerId ? "You" : otherParty?.business_name || otherParty?.full_name || (isBrandViewer ? "Creator" : "A brand"),
              snippet: snippetForMessage(target),
            }
          : null;
      return {
        id: r.id,
        sender_id: r.sender_id,
        type: r.type,
        body: r.body,
        offer: r.offer,
        file: r.file,
        campaignSnapshot: r.campaign_snapshot,
        agreementId: r.agreement_id,
        created_at: r.created_at,
        deletedAt: r.deleted_at,
        replyTo,
      };
    });
  }
  const currentIdx = COLLAB_STAGE_SEQUENCE.indexOf(collab.stage as CollabStage);
  // Strictly BEFORE the current stage, not <= — being AT a stage means
  // that milestone is still in progress, not finished yet (e.g. at
  // "agreement" the agreement is still pending signature, so "Agreement
  // signed" shouldn't tick green until the collaboration has actually
  // moved past it into "scheduling"). Matches StageTimeline's own
  // done/active split.
  // "Escrow funded" isn't shown as a step on any timeline.
  const progressSteps = COLLAB_STAGE_SEQUENCE.filter((s) => s !== "escrow_funded" && (s !== "invitation" || currentIdx >= 0))
    .map((s) => ({
      label: PROGRESS_LABELS[s] ?? COLLAB_STAGE_LABEL[s],
      done: currentIdx >= 0 && COLLAB_STAGE_SEQUENCE.indexOf(s) < currentIdx,
    }));

  const deliverableFiles = (deliverables ?? []).map((d) => ({
    label: `${d.type} submission`,
    url: d.submission_url as string,
    sourceLabel: new Date(d.created_at).toLocaleDateString("en-IN", { day: "2-digit", month: "short" }),
    at: d.created_at,
  }));
  const chatFiles = messages
    .filter((m) => m.type === "file" && m.file)
    .map((m) => ({
      label: m.file!.name,
      url: m.file!.url,
      sourceLabel: new Date(m.created_at).toLocaleDateString("en-IN", { day: "2-digit", month: "short" }),
      at: m.created_at,
    }));
  const sharedFiles = [...deliverableFiles, ...chatFiles]
    .sort((a, b) => b.at.localeCompare(a.at))
    .map(({ label, url, sourceLabel }) => ({ label, url, sourceLabel }));

  const builtBrief = campaign ? buildCampaignBrief(campaign) : null;
  // The tier's name as Admin → Influencer Tiers has it now.
  const campaignBrief = builtBrief?.followerTier ? { ...builtBrief, followerTier: followerTierLabels(await getFollowerTiers())[builtBrief.followerTier] ?? builtBrief.followerTier } : builtBrief;
  const layout = agreementRow
    ? await loadAgreementLayout(supabase, agreementRow, { campaign_id: collab.campaign_id, campaignType: (campaign as { campaign_type?: string | null } | null)?.campaign_type })
    : null;
  const agreement: ChatAgreementSummary | null = agreementRow && layout
    ? {
        layout: hideLayoutContacts(layout),
        id: agreementRow.id,
        amount: Number(agreementRow.amount),
        scopeOfWork: hideContacts(agreementRow.scope_of_work),
        deliverablesText: hideContacts(agreementRow.deliverables_text),
        paymentTerms: hideContacts(agreementRow.payment_terms),
        usageRights: hideContacts(agreementRow.usage_rights),
        additionalTerms: hideContacts(agreementRow.additional_terms),
        sentAt: agreementRow.sent_at,
        signedBrandAt: agreementRow.signed_brand_at,
        signedCreatorAt: agreementRow.signed_creator_at,
      }
    : null;

  return {
    threadId: thread?.id ?? null,
    collaborationId: collab.id,
    campaignId: collab.campaign_id,
    brandId: collab.brand_id,
    otherPartyId,
    otherPartyName: otherParty?.business_name || otherParty?.full_name || (isBrandViewer ? "Creator" : "A brand"),
    otherPartyCategory: otherParty?.category ?? null,
    otherPartyAvatarUrl: otherParty?.avatarUrl ?? null,
    campaignTitle: campaign?.title ?? null,
    campaignCoverUrl: campaign?.cover_url ?? null,
    campaignBrief,
    agreement,
    stage: collab.stage as CollabStage,
    amount: collab.amount,
    deadline: collab.deadline,
    otherPartyLastReadAt,
    messages,
    progressSteps,
    sharedFiles,
    kickoff: campaign && !kickoffRow.error ? withoutClosedAccess(buildKickoff(campaign as KickoffCampaign, kickoffRow.data as KickoffRow | null), (kickoffRow.data as { stage?: string } | null)?.stage) : null,
  };
}

/** A finished or cancelled deal no longer shows the service login (link, user ID, password). */
function withoutClosedAccess(k: KickoffState | null, stage: string | undefined): KickoffState | null {
  if (!k || !k.service || !stage || !["completion", "rating", "declined", "cancelled"].includes(stage)) return k;
  return { ...k, service: null };
}
