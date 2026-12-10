"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { notifyProfile } from "@/lib/notify";
import { fmtDate } from "@/lib/format";
import { buildKickoff, hoursOn, isVisitDayAllowed, KICKOFF_SELECT, productDue, todayIst, visitDue, type KickoffRow, type KickoffState } from "@/lib/kickoff";

// The deal chat's kickoff buttons: the creator confirms the visit day or that the product
// arrived (which starts their delivery clock); the brand can mark the product as shipped.

export type KickoffResult = { error?: string; success?: string };

const CLOSED = new Set(["completion", "rating", "declined", "cancelled"]);
const FUNDED = new Set(["escrow_funded", "content_creation", "content_submission", "review", "revision", "approval", "payment", "completion", "rating"]);
const MIGRATION = "Run supabase/migrations/0106_collab_kickoff.sql in Supabase first.";

type Ctx = {
  supabase: Awaited<ReturnType<typeof createClient>>;
  collab: { id: string; brand_id: string; creator_id: string; stage: string; amount: number | null } & KickoffRow;
  kickoff: KickoffState;
  isBrand: boolean;
  myName: string;
};

async function load(collaborationId: string): Promise<Ctx | { error: string }> {
  const profile = await getCurrentProfile();
  const supabase = await createClient();
  const { data: collab, error } = await supabase
    .from("collaborations")
    .select(KICKOFF_SELECT)
    .eq("id", String(collaborationId))
    .maybeSingle();
  if (error) return { error: /column|schema cache/i.test(error.message) ? MIGRATION : error.message };
  if (!collab || (collab.brand_id !== profile.id && collab.creator_id !== profile.id)) return { error: "Collaboration not found." };
  if (CLOSED.has(collab.stage)) return { error: "This collaboration is closed." };

  // Same rule as the chat: both signatures, and for a paid deal the payment secured.
  const { data: agreements } = await supabase.from("agreements").select("signed_brand_at, signed_creator_at").eq("collaboration_id", collab.id);
  if (!(agreements ?? []).some((a) => a.signed_brand_at && a.signed_creator_at)) return { error: "Both of you sign the agreement first." };
  if (Number(collab.amount ?? 0) > 0 && !FUNDED.has(collab.stage)) return { error: "The brand secures the payment first." };

  const { data: campaign } = collab.campaign_id
    ? await supabase.from("campaigns").select("execution_mode, start_date, end_date, visit_location, eligibility").eq("id", collab.campaign_id).maybeSingle()
    : { data: null };
  const kickoff = campaign ? buildKickoff(campaign, collab) : null;
  if (!kickoff) return { error: "This campaign has no visit or product step." };
  return {
    supabase,
    collab,
    kickoff,
    isBrand: collab.brand_id === profile.id,
    myName: profile.business_name || profile.full_name || profile.username || (collab.brand_id === profile.id ? "The brand" : "The creator"),
  };
}

async function note(c: Ctx, body: string) {
  const { data: thread } = await c.supabase.from("chat_threads").select("id").eq("collaboration_id", c.collab.id).maybeSingle();
  if (thread) await c.supabase.from("chat_messages").insert({ thread_id: thread.id, sender_id: null, type: "system", body });
}

function refresh(id: string) {
  for (const p of [`/creator/chat/${id}`, `/brand/chat/${id}`, `/creator/collaborations/${id}`, `/brand/collaborations/${id}`, "/creator/chat", "/brand/chat", "/creator/collaborations", "/brand/collaborations"]) revalidatePath(p);
}

const dueText = (dueAt: string | null) => (dueAt ? ` Content is due by ${fmtDate(dueAt)}.` : "");
/** The collaboration's deadline column (a date) follows the clock, so lists and reminders match. */
const dueDay = (dueAt: string | null) => (dueAt ? todayIst(Date.parse(dueAt)) : undefined);

/** Creator: "I'll come on this day" (visit / event). Can be changed until the chosen day. */
export async function confirmVisitDay(collaborationId: string, day: string): Promise<KickoffResult> {
  const c = await load(collaborationId);
  if ("error" in c) return c;
  if (c.isBrand) return { error: "Only the creator confirms the visit." };
  if (c.kickoff.kind === "product") return { error: "This campaign has no visit." };
  if (c.collab.visit_on && c.collab.visit_on < todayIst()) return { error: "The visit day has passed. Ask the brand in the chat if it needs to change." };
  if (c.collab.visit_on === day) return { success: "Already confirmed for this day." };
  if (!isVisitDayAllowed(c.kickoff, day)) return { error: "Pick one of the campaign's visit days." };

  const { startedAt, dueAt } = visitDue(day, c.kickoff.days);
  const changed = !!c.collab.visit_on && c.collab.visit_on !== day;
  const { error } = await c.supabase
    .from("collaborations")
    .update({ visit_on: day, visit_confirmed_at: new Date().toISOString(), clock_started_at: startedAt, due_at: dueAt, ...(dueAt ? { deadline: dueDay(dueAt) } : {}) })
    .eq("id", c.collab.id);
  if (error) return { error: error.message };

  const hours = hoursOn(c.kickoff.slots, day);
  const what = c.kickoff.kind === "event" ? "the event" : "the visit";
  await note(c, `${c.myName} ${changed ? "changed" : "confirmed"} ${what}: ${fmtDate(day)}${hours ? `, ${hours}` : ""}${c.kickoff.place ? ` at ${c.kickoff.place}` : ""}.${dueText(dueAt)}`);
  await notifyProfile(c.collab.brand_id, {
    category: "collaboration",
    title: changed ? "Visit day changed" : c.kickoff.kind === "event" ? "Creator confirmed the event" : "Creator confirmed the visit",
    sub: `${c.myName}: ${fmtDate(day)}${hours ? `, ${hours}` : ""}`,
    link: `/brand/chat/${c.collab.id}`,
  });
  refresh(c.collab.id);
  return { success: changed ? "Visit day changed." : "Confirmed. The brand has been told." };
}

/** Brand: the product is on its way (optional; tracking number or courier note). */
export async function markProductShipped(collaborationId: string, tracking: string): Promise<KickoffResult> {
  const c = await load(collaborationId);
  if ("error" in c) return c;
  if (!c.isBrand) return { error: "Only the brand marks the product as shipped." };
  if (c.kickoff.kind !== "product") return { error: "This campaign has no product to send." };
  if (c.collab.product_received_at) return { error: "The creator has already received it." };
  const t = String(tracking ?? "").trim().slice(0, 200) || null;
  const { error } = await c.supabase.from("collaborations").update({ product_shipped_at: new Date().toISOString(), product_tracking: t }).eq("id", c.collab.id);
  if (error) return { error: error.message };
  await note(c, `${c.myName} shipped the product.${t ? ` Tracking: ${t}.` : ""} Tap "Received" when it arrives to start your ${c.kickoff.days ? `${c.kickoff.days}-day ` : ""}delivery time.`);
  await notifyProfile(c.collab.creator_id, { category: "collaboration", title: "Your product is on the way", sub: t ? `Tracking: ${t}` : `${c.myName} shipped it`, link: `/creator/chat/${c.collab.id}` });
  refresh(c.collab.id);
  return { success: "Marked as shipped. The creator has been told." };
}

/** Creator: the product arrived. Starts the delivery clock. */
export async function markProductReceived(collaborationId: string): Promise<KickoffResult> {
  const c = await load(collaborationId);
  if ("error" in c) return c;
  if (c.isBrand) return { error: "Only the creator confirms they received it." };
  if (c.kickoff.kind !== "product" && c.kickoff.kind !== "service") return { error: "This campaign has no product." };
  if (c.collab.product_received_at) return { success: "Already marked as received." };
  if (c.kickoff.kind === "service" && !c.kickoff.service) return { error: "The brand hasn't shared the service access yet." };
  const what = c.kickoff.kind === "service" ? "the service access" : "the product";
  const now = new Date().toISOString();
  const dueAt = productDue(now, c.kickoff.days);
  const { error } = await c.supabase
    .from("collaborations")
    .update({ product_received_at: now, clock_started_at: now, due_at: dueAt, ...(dueAt ? { deadline: dueDay(dueAt) } : {}) })
    .eq("id", c.collab.id);
  if (error) return { error: error.message };
  await note(c, `${c.myName} received ${what}. The delivery time has started.${dueText(dueAt)}`);
  await notifyProfile(c.collab.brand_id, { category: "collaboration", title: `Creator received ${what}`, sub: dueAt ? `Content due by ${fmtDate(dueAt)}` : c.myName, link: `/brand/chat/${c.collab.id}` });
  refresh(c.collab.id);
  return { success: "Marked as received. Your delivery time has started." };
}

/** Brand: shares the service access (link, user ID, password) for a service campaign. Can be updated until received. */
export async function shareServiceAccess(collaborationId: string, input: { link: string; user: string; password: string; code?: string; notes?: string; validUntil?: string }): Promise<KickoffResult> {
  const c = await load(collaborationId);
  if ("error" in c) return c;
  if (!c.isBrand) return { error: "Only the brand shares the service access." };
  if (c.kickoff.kind !== "service") return { error: "This campaign has no service to share." };
  const clip = (v: unknown, n: number) => String(v ?? "").trim().slice(0, n);
  const link = clip(input?.link, 500);
  const user = clip(input?.user, 200);
  const password = clip(input?.password, 200);
  const code = clip(input?.code, 100);
  const notes = clip(input?.notes, 1000);
  const validUntil = /^d{4}-d{2}-d{2}$/.test(String(input?.validUntil ?? "")) ? String(input?.validUntil) : "";
  if (!link && !user && !code) return { error: "Add the service link, the user ID or a code." };
  if (user && !password && !link) return { error: "Add the password for this user ID." };
  if (validUntil && validUntil < todayIst()) return { error: "The access end date can't be in the past." };
  if (link && !/^https?:\/\/\S+$/i.test(link)) return { error: "The link must start with http:// or https://" };
  const update = c.collab.product_received_at;
  const { error } = await c.supabase
    .from("collaborations")
    .update({ service_access: { link, user, password, code, notes, validUntil, issue: "", issueAt: "" }, ...(c.collab.product_shipped_at ? {} : { product_shipped_at: new Date().toISOString() }) })
    .eq("id", c.collab.id);
  if (error) return { error: /service_access|column|schema cache/i.test(error.message) ? "Run supabase/migrations/0109_collab_service_access.sql in Supabase first." : error.message };
  // The chat note never carries the credentials themselves.
  await note(c, update ? `${c.myName} updated the service access details.` : `${c.myName} shared the service access. Tap "Received" once you can use it to start your ${c.kickoff.days ? `${c.kickoff.days}-day ` : ""}delivery time.`);
  await notifyProfile(c.collab.creator_id, { category: "collaboration", title: update ? "Service access updated" : "Your service access is ready", sub: `${c.myName} shared the login details in your deal chat`, link: `/creator/chat/${c.collab.id}` });
  refresh(c.collab.id);
  return { success: update ? "Access details updated." : "Access shared with the creator." };
}

/** Creator: the shared access doesn't work. Tells the brand; the delivery clock does not start. */
export async function reportServiceIssue(collaborationId: string, problem: string): Promise<KickoffResult> {
  const c = await load(collaborationId);
  if ("error" in c) return c;
  if (c.isBrand) return { error: "Only the creator reports a problem with the access." };
  if (c.kickoff.kind !== "service" || !c.kickoff.service) return { error: "There's no service access to report yet." };
  if (c.collab.product_received_at) return { error: "You've already confirmed the access." };
  const text = String(problem ?? "").trim().slice(0, 300) || "I can't log in with these details.";
  const { error } = await c.supabase
    .from("collaborations")
    .update({ service_access: { ...c.kickoff.service, issue: text, issueAt: new Date().toISOString() } })
    .eq("id", c.collab.id);
  if (error) return { error: error.message };
  await note(c, `${c.myName} can't use the service access yet: "${text}". The delivery time starts only after they confirm it works.`);
  await notifyProfile(c.collab.brand_id, { category: "collaboration", title: "Creator can't use the access", sub: text, link: `/brand/chat/${c.collab.id}` });
  refresh(c.collab.id);
  return { success: "The brand has been told. Your time starts only after you confirm the access works." };
}
