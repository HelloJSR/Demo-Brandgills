import { createClient } from "@/lib/supabase/server";
import { getPublicProfilesByIds } from "@/lib/collaboration-data";
import { COLLAB_STAGE_SEQUENCE, COLLAB_STAGE_LABEL, type CollabStage } from "@brandgills/shared";
import type { ChatOffer, ChatFile } from "@/lib/actions/collaboration";

export interface ChatConversation {
  collaborationId: string;
  threadId: string | null;
  brandId: string;
  brandName: string;
  brandCategory: string | null;
  campaignTitle: string | null;
  stage: CollabStage;
  lastMessage: string | null;
  lastMessageAt: string | null;
}

export interface ChatStats {
  activeConversations: number;
  openCollaborations: number;
  avgResponseMinutes: number | null;
}

const TERMINAL_STAGES = new Set(["declined", "cancelled", "completion", "rating"]);

export async function getCreatorChatConversations(creatorId: string): Promise<{ conversations: ChatConversation[]; stats: ChatStats }> {
  const supabase = await createClient();

  const { data: collabs } = await supabase
    .from("collaborations")
    .select("id, campaign_id, brand_id, stage")
    .eq("creator_id", creatorId)
    .order("created_at", { ascending: false });

  const rows = collabs ?? [];
  const collabIds = rows.map((c) => c.id);

  const [{ data: threads }, brandById, { data: campaignRows }] = await Promise.all([
    collabIds.length
      ? supabase.from("chat_threads").select("id, collaboration_id").in("collaboration_id", collabIds)
      : Promise.resolve({ data: [] as { id: string; collaboration_id: string }[] }),
    getPublicProfilesByIds(Array.from(new Set(rows.map((c) => c.brand_id)))),
    (async () => {
      const campaignIds = rows.map((c) => c.campaign_id).filter((id): id is string => !!id);
      if (!campaignIds.length) return { data: [] as { id: string; title: string }[] };
      return supabase.from("campaigns").select("id, title").in("id", campaignIds);
    })(),
  ]);

  const campaignTitleById = new Map((campaignRows ?? []).map((c) => [c.id, c.title]));
  const threadByCollab = new Map((threads ?? []).map((t) => [t.collaboration_id, t.id]));
  const threadIds = (threads ?? []).map((t) => t.id);

  const { data: lastMessages } = threadIds.length
    ? await supabase
        .from("chat_messages")
        .select("thread_id, body, created_at, sender_id")
        .in("thread_id", threadIds)
        .order("created_at", { ascending: false })
    : { data: [] as { thread_id: string; body: string | null; created_at: string; sender_id: string | null }[] };

  const lastByThread = new Map<string, { body: string | null; created_at: string }>();
  for (const m of lastMessages ?? []) {
    if (!lastByThread.has(m.thread_id)) lastByThread.set(m.thread_id, { body: m.body, created_at: m.created_at });
  }

  const conversations: ChatConversation[] = rows.map((c) => {
    const brand = brandById.get(c.brand_id);
    const threadId = threadByCollab.get(c.id) ?? null;
    const last = threadId ? lastByThread.get(threadId) : undefined;
    return {
      collaborationId: c.id,
      threadId,
      brandId: c.brand_id,
      brandName: brand?.business_name || brand?.full_name || "A brand",
      brandCategory: brand?.category ?? null,
      campaignTitle: c.campaign_id ? campaignTitleById.get(c.campaign_id) ?? null : null,
      stage: c.stage as CollabStage,
      lastMessage: last?.body ?? null,
      lastMessageAt: last?.created_at ?? null,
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

export interface ChatMessageRow {
  id: string;
  sender_id: string | null;
  type: "text" | "offer" | "system" | "file";
  body: string | null;
  offer: ChatOffer | null;
  file: ChatFile | null;
  created_at: string;
}

export interface ChatThreadDetail {
  collaborationId: string;
  campaignId: string | null;
  brandId: string;
  brandName: string;
  brandCategory: string | null;
  campaignTitle: string | null;
  campaignCoverUrl: string | null;
  stage: CollabStage;
  amount: number | null;
  deadline: string | null;
  messages: ChatMessageRow[];
  progressSteps: { label: string; done: boolean }[];
  sharedFiles: { label: string; url: string; sourceLabel: string }[];
}

const PROGRESS_LABELS: Partial<Record<CollabStage, string>> = {
  invitation: "Invitation sent",
  agreement: "Agreement signed",
  escrow_funded: "Escrow funded",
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

  const [{ data: thread }, brandById, { data: campaign }, { data: deliverables }] = await Promise.all([
    supabase.from("chat_threads").select("id").eq("collaboration_id", collaborationId).maybeSingle(),
    getPublicProfilesByIds([collab.brand_id]),
    collab.campaign_id
      ? supabase.from("campaigns").select("id, title, cover_url").eq("id", collab.campaign_id).maybeSingle()
      : Promise.resolve({ data: null }),
    supabase
      .from("deliverables")
      .select("id, type, submission_url, created_at")
      .eq("collaboration_id", collaborationId)
      .not("submission_url", "is", null)
      .order("created_at", { ascending: false }),
  ]);

  let messages: ChatMessageRow[] = [];
  if (thread) {
    const { data } = await supabase
      .from("chat_messages")
      .select("id, sender_id, type, body, offer, file, created_at")
      .eq("thread_id", thread.id)
      .order("created_at", { ascending: true });
    messages = data ?? [];
  }

  const brand = brandById.get(collab.brand_id);
  const currentIdx = COLLAB_STAGE_SEQUENCE.indexOf(collab.stage as CollabStage);
  const progressSteps = COLLAB_STAGE_SEQUENCE.filter((s) => s !== "invitation" || currentIdx >= 0)
    .map((s) => ({
      label: PROGRESS_LABELS[s] ?? COLLAB_STAGE_LABEL[s],
      done: currentIdx >= 0 && COLLAB_STAGE_SEQUENCE.indexOf(s) <= currentIdx,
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

  return {
    collaborationId: collab.id,
    campaignId: collab.campaign_id,
    brandId: collab.brand_id,
    brandName: brand?.business_name || brand?.full_name || "A brand",
    brandCategory: brand?.category ?? null,
    campaignTitle: campaign?.title ?? null,
    campaignCoverUrl: campaign?.cover_url ?? null,
    stage: collab.stage as CollabStage,
    amount: collab.amount,
    deadline: collab.deadline,
    messages,
    progressSteps,
    sharedFiles,
  };
}
