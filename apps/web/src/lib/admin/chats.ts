import "server-only";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { displayName, getProfilesMap, type AdminProfileLite } from "@/lib/admin/data";

// Admin → Deal Chats: every brand ↔ creator conversation on the platform,
// readable in full whenever a review is needed (disputes, complaints, audits).
// Reads go through the admin's own session (RLS: operations / support / super
// admins); deleted-message originals come from the admin-only archive
// (migration 0056) through the service role.

export interface DealChatListItem {
  threadId: string;
  collaborationId: string | null;
  brand: { id: string; name: string };
  creator: { id: string; name: string };
  campaignTitle: string | null;
  stage: string | null;
  locked: boolean;
  messages: number;
  files: number;
  last: { at: string; preview: string; by: string } | null;
  startedAt: string;
}

export interface DealChatMessage {
  id: string;
  senderId: string | null;
  side: "brand" | "creator" | "system";
  senderName: string;
  type: string;
  body: string | null;
  file: { url?: string; name?: string; size?: number; type?: string } | null;
  offer: { amount?: number; deliverables?: string; status?: string; deadline?: string; note?: string } | null;
  snapshot: Record<string, unknown> | null;
  replyToId: string | null;
  createdAt: string;
  deletedAt: string | null;
  /** True when the content shown was restored from the admin archive. */
  restored: boolean;
}

export interface DealChat {
  threadId: string;
  collaborationId: string | null;
  locked: boolean;
  brand: AdminProfileLite | undefined;
  creator: AdminProfileLite | undefined;
  brandId: string;
  creatorId: string;
  campaignTitle: string | null;
  stage: string | null;
  amount: number | null;
  startedAt: string;
  brandLastReadAt: string | null;
  creatorLastReadAt: string | null;
  messages: DealChatMessage[];
}

const PAGE = 25;

export function previewOf(m: { type: string; body: string | null; deleted_at?: string | null; file?: { name?: string } | null }): string {
  if (m.deleted_at) return "Message deleted";
  if (m.type === "file") return `📎 ${m.file?.name ?? "File"}`;
  if (m.type === "offer") return "💼 Offer sent";
  if (m.type === "agreement") return "📄 Agreement shared";
  if (m.type === "campaign_details") return "📋 Campaign details shared";
  return (m.body ?? "").replace(/\s+/g, " ").slice(0, 140);
}

export async function listDealChats(opts: { q?: string; filter?: string; page: number }) {
  const supabase = await createClient();
  const from = (opts.page - 1) * PAGE;

  let query = supabase.from("chat_threads").select("id, collaboration_id, campaign_id, brand_id, creator_id, locked, created_at", { count: "exact" }).order("created_at", { ascending: false });
  if (opts.filter === "locked") query = query.eq("locked", true);
  if (opts.filter === "open") query = query.eq("locked", false);

  // Tile filters: chats active in the last 24h, with files, or with deleted messages.
  if (opts.filter === "recent" || opts.filter === "files" || opts.filter === "deleted") {
    let ids: string[] = [];
    if (opts.filter === "deleted") {
      try {
        ids = ((await createAdminClient().from("chat_message_archive").select("thread_id").limit(5000)).data ?? []).map((r) => r.thread_id as string);
      } catch {
        ids = [];
      }
    } else {
      const m = supabase.from("chat_messages").select("thread_id");
      const { data } = await (opts.filter === "recent" ? m.gte("created_at", new Date(Date.now() - 86_400_000).toISOString()) : m.eq("type", "file")).limit(5000);
      ids = (data ?? []).map((r) => r.thread_id as string);
    }
    const unique = Array.from(new Set(ids));
    if (!unique.length) return { items: [] as DealChatListItem[], total: 0, pageSize: PAGE };
    query = query.in("id", unique);
  }

  // Search by either party's name / username, or the campaign title.
  if (opts.q) {
    const like = `%${opts.q}%`;
    const [{ data: people }, { data: camps }] = await Promise.all([
      supabase.from("profiles").select("id").or(`full_name.ilike.${like},business_name.ilike.${like},username.ilike.${like}`).limit(200),
      supabase.from("campaigns").select("id").ilike("title", like).limit(200),
    ]);
    const pids = (people ?? []).map((p) => p.id);
    const cids = (camps ?? []).map((c) => c.id);
    const ors = [...(pids.length ? [`brand_id.in.(${pids.join(",")})`, `creator_id.in.(${pids.join(",")})`] : []), ...(cids.length ? [`campaign_id.in.(${cids.join(",")})`] : [])];
    if (!ors.length) return { items: [] as DealChatListItem[], total: 0, pageSize: PAGE };
    query = query.or(ors.join(","));
  }

  const { data: threads, count } = await query.range(from, from + PAGE - 1);
  const rows = (threads ?? []) as { id: string; collaboration_id: string | null; campaign_id: string | null; brand_id: string; creator_id: string; locked: boolean; created_at: string }[];
  if (!rows.length) return { items: [] as DealChatListItem[], total: count ?? 0, pageSize: PAGE };

  const threadIds = rows.map((r) => r.id);
  const collabIds = rows.map((r) => r.collaboration_id).filter((x): x is string => !!x);
  const campaignIds = rows.map((r) => r.campaign_id).filter((x): x is string => !!x);
  const [{ data: msgs }, people, { data: collabs }, { data: camps }] = await Promise.all([
    supabase.from("chat_messages").select("thread_id, sender_id, type, body, file, deleted_at, created_at").in("thread_id", threadIds).order("created_at", { ascending: false }).limit(5000),
    getProfilesMap(rows.flatMap((r) => [r.brand_id, r.creator_id])),
    collabIds.length ? supabase.from("collaborations").select("id, stage, campaign_id").in("id", collabIds) : Promise.resolve({ data: [] }),
    campaignIds.length ? supabase.from("campaigns").select("id, title").in("id", campaignIds) : Promise.resolve({ data: [] }),
  ]);
  const stageBy = new Map(((collabs ?? []) as { id: string; stage: string }[]).map((c) => [c.id, c.stage]));
  const titleBy = new Map(((camps ?? []) as { id: string; title: string }[]).map((c) => [c.id, c.title]));
  const stats = new Map<string, { n: number; files: number; last: DealChatListItem["last"] }>();
  for (const m of (msgs ?? []) as { thread_id: string; sender_id: string | null; type: string; body: string | null; file: { name?: string } | null; deleted_at: string | null; created_at: string }[]) {
    const e = stats.get(m.thread_id) ?? { n: 0, files: 0, last: null };
    e.n++;
    if (m.type === "file") e.files++;
    if (!e.last) e.last = { at: m.created_at, preview: previewOf(m), by: m.sender_id ? displayName(people.get(m.sender_id)) : "BrandGills" };
    stats.set(m.thread_id, e);
  }

  const items: DealChatListItem[] = rows.map((r) => {
    const st = stats.get(r.id);
    return {
      threadId: r.id,
      collaborationId: r.collaboration_id,
      brand: { id: r.brand_id, name: displayName(people.get(r.brand_id)) },
      creator: { id: r.creator_id, name: displayName(people.get(r.creator_id)) },
      campaignTitle: r.campaign_id ? (titleBy.get(r.campaign_id) ?? null) : null,
      stage: r.collaboration_id ? (stageBy.get(r.collaboration_id) ?? null) : null,
      locked: r.locked,
      messages: st?.n ?? 0,
      files: st?.files ?? 0,
      last: st?.last ?? null,
      startedAt: r.created_at,
    };
  });
  return { items, total: count ?? 0, pageSize: PAGE };
}

export async function getDealChatStats() {
  const supabase = await createClient();
  const since = new Date(Date.now() - 86_400_000).toISOString();
  const head = { count: "exact" as const, head: true };
  const [threads, locked, today, files] = await Promise.all([
    supabase.from("chat_threads").select("id", head),
    supabase.from("chat_threads").select("id", head).eq("locked", true),
    supabase.from("chat_messages").select("id", head).gte("created_at", since),
    supabase.from("chat_messages").select("id", head).eq("type", "file"),
  ]);
  let deleted = 0;
  try {
    deleted = (await createAdminClient().from("chat_message_archive").select("message_id", head)).count ?? 0;
  } catch {
    deleted = 0;
  }
  return { threads: threads.count ?? 0, locked: locked.count ?? 0, last24h: today.count ?? 0, files: files.count ?? 0, deleted };
}

export async function getDealChat(threadId: string): Promise<DealChat | null> {
  const supabase = await createClient();
  const { data: t } = await supabase.from("chat_threads").select("*").eq("id", threadId).maybeSingle();
  if (!t) return null;
  const thread = t as { id: string; collaboration_id: string | null; campaign_id: string | null; brand_id: string; creator_id: string; locked: boolean; created_at: string; brand_last_read_at?: string | null; creator_last_read_at?: string | null };

  const [{ data: msgs }, { data: collab }, { data: camp }] = await Promise.all([
    supabase.from("chat_messages").select("*").eq("thread_id", threadId).order("created_at", { ascending: true }).limit(10000),
    thread.collaboration_id ? supabase.from("collaborations").select("stage, amount").eq("id", thread.collaboration_id).maybeSingle() : Promise.resolve({ data: null }),
    thread.campaign_id ? supabase.from("campaigns").select("title").eq("id", thread.campaign_id).maybeSingle() : Promise.resolve({ data: null }),
  ]);

  // Originals of messages the sender deleted (admin-only archive).
  const archive = new Map<string, { type: string; body: string | null; file: DealChatMessage["file"]; offer: DealChatMessage["offer"] }>();
  try {
    const { data } = await createAdminClient().from("chat_message_archive").select("message_id, type, body, file, offer").eq("thread_id", threadId);
    for (const a of (data ?? []) as { message_id: string; type: string; body: string | null; file: DealChatMessage["file"]; offer: DealChatMessage["offer"] }[]) archive.set(a.message_id, a);
  } catch {
    /* table not there yet (migration 0056) */
  }

  const rows = (msgs ?? []) as Record<string, unknown>[];
  const people = await getProfilesMap([thread.brand_id, thread.creator_id, ...rows.map((m) => m.sender_id as string | null)]);
  const messages: DealChatMessage[] = rows.map((m) => {
    const id = String(m.id);
    const senderId = (m.sender_id as string | null) ?? null;
    const arch = m.deleted_at ? archive.get(id) : undefined;
    return {
      id,
      senderId,
      side: senderId === thread.brand_id ? "brand" : senderId === thread.creator_id ? "creator" : "system",
      senderName: senderId ? displayName(people.get(senderId)) : "BrandGills",
      type: String(arch?.type ?? m.type ?? "text"),
      body: (arch ? arch.body : (m.body as string | null)) ?? null,
      file: (arch ? arch.file : (m.file as DealChatMessage["file"])) ?? null,
      offer: (arch ? arch.offer : (m.offer as DealChatMessage["offer"])) ?? null,
      snapshot: (m.campaign_snapshot as Record<string, unknown> | null) ?? null,
      replyToId: (m.reply_to_id as string | null) ?? null,
      createdAt: String(m.created_at),
      deletedAt: (m.deleted_at as string | null) ?? null,
      restored: !!arch,
    };
  });

  return {
    threadId: thread.id,
    collaborationId: thread.collaboration_id,
    locked: thread.locked,
    brand: people.get(thread.brand_id),
    creator: people.get(thread.creator_id),
    brandId: thread.brand_id,
    creatorId: thread.creator_id,
    campaignTitle: (camp as { title?: string } | null)?.title ?? null,
    stage: (collab as { stage?: string } | null)?.stage ?? null,
    amount: (collab as { amount?: number } | null)?.amount != null ? Number((collab as { amount: number }).amount) : null,
    startedAt: thread.created_at,
    brandLastReadAt: thread.brand_last_read_at ?? null,
    creatorLastReadAt: thread.creator_last_read_at ?? null,
    messages,
  };
}
