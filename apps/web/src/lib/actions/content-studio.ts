"use server";

import { revalidatePath } from "next/cache";
import type { Profile } from "@brandgills/shared";
import { createClient } from "@/lib/supabase/server";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { currentWorkspaceRole, getActor } from "@/lib/workspace";
import { createAdminClient } from "@/lib/supabase/admin";
import { getPlatformSettings } from "@/lib/platform-settings";
import { aiAvailability, generateText } from "@/lib/ai";
import { isStudioDemo } from "@/lib/demo/guard";
import { PLANNER_COLUMNS, plannerItem, type PlannerRow } from "@/lib/content-studio/data";
import { CS_CHANNELS, CS_STATUS_LABEL, type CsChannel, type CsInput, type CsItem, type CsResult } from "@/lib/content-studio/types";

// Write side of the AI Content Studio Content Calendar (content_campaigns).
// RLS also checks every write: the brand, or a workspace editor and above.

const PATH = "/brand/ai-studio";
// A few minutes of slack, so a time picked "now" isn't refused by the time it arrives.
const PAST_SLACK_MS = 5 * 60 * 1000;

type Ctx = { profile: Profile; personId: string; supabase: Awaited<ReturnType<typeof createClient>> };

async function ctx(): Promise<Ctx | { error: string }> {
  const profile = await getCurrentProfile();
  if (profile.account_type !== "brand" && profile.account_type !== "agency") return { error: "The Content Calendar is for brand accounts." };
  const role = await currentWorkspaceRole();
  if (role === "viewer") return { error: "Your role can view the calendar but not change it. Ask a workspace admin for editor access." };
  const actor = await getActor();
  return { profile, personId: actor?.id ?? profile.id, supabase: await createClient() };
}

function parseStart(iso: string): Date | null {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** Checks and tidies the form; returns the row to write or an error message. */
function clean(input: CsInput, opts: { checkFuture: boolean }) {
  const channel = CS_CHANNELS.find((c) => c.id === input.channel);
  if (!channel) return { error: "Pick a channel." };
  if (channel.soon) return { error: `${channel.label} are coming soon.` };
  const name = String(input.name ?? "").trim().replace(/\s+/g, " ").slice(0, 120);
  if (!name) return { error: "Give it a title." };
  const brief = String(input.brief ?? "").trim().slice(0, 2000) || null;
  if (!(input.status in CS_STATUS_LABEL)) return { error: "Pick a status." };
  const start = parseStart(input.start);
  if (!start) return { error: "Pick a valid date and time." };
  if (opts.checkFuture && start.getTime() < Date.now() - PAST_SLACK_MS) return { error: "Pick a date and time that hasn't passed yet." };
  return { row: { channel: channel.id, name, brief, status: input.status, ready: !!input.ready, start_at: start.toISOString() } };
}

const missingTable = (msg: string | undefined) => !!msg && /content_campaigns/.test(msg) && /(does not exist|schema cache|not find)/i.test(msg);
const dbError = (msg: string | undefined) =>
  missingTable(msg) ? "The Content Calendar's database update (migration 0101) hasn't been run yet." : "Couldn't save it. Please try again.";

export async function createContentCampaign(input: CsInput): Promise<CsResult> {
  const c = await ctx();
  if ("error" in c) return { error: c.error };
  const v = clean(input, { checkFuture: true });
  if ("error" in v) return { error: v.error as string };
  const { data, error } = await c.supabase
    .from("content_campaigns")
    .insert({ ...v.row, brand_id: c.profile.id, created_by: c.personId })
    .select(PLANNER_COLUMNS)
    .single<PlannerRow>();
  if (error || !data) return { error: dbError(error?.message) };
  revalidatePath(PATH);
  return { item: plannerItem(data) };
}

export async function updateContentCampaign(id: string, input: CsInput): Promise<CsResult> {
  const c = await ctx();
  if ("error" in c) return { error: c.error };
  const { data: before } = await c.supabase.from("content_campaigns").select("start_at").eq("id", id).eq("brand_id", c.profile.id).maybeSingle<{ start_at: string }>();
  if (!before) return { error: "That item no longer exists." };
  // Only a changed date has to be in the future: editing the notes of a past campaign is fine.
  const dateChanged = parseStart(input.start)?.getTime() !== new Date(before.start_at).getTime();
  const v = clean(input, { checkFuture: dateChanged });
  if ("error" in v) return { error: v.error as string };
  const { data, error } = await c.supabase
    .from("content_campaigns")
    .update({ ...v.row, updated_at: new Date().toISOString() })
    .eq("id", id)
    .eq("brand_id", c.profile.id)
    .select(PLANNER_COLUMNS)
    .single<PlannerRow>();
  if (error || !data) return { error: dbError(error?.message) };
  revalidatePath(PATH);
  return { item: plannerItem(data) };
}

export async function rescheduleContentCampaign(id: string, startIso: string): Promise<CsResult> {
  const c = await ctx();
  if ("error" in c) return { error: c.error };
  const start = parseStart(startIso);
  if (!start) return { error: "Pick a valid date and time." };
  if (start.getTime() < Date.now() - PAST_SLACK_MS) return { error: "Pick a date and time that hasn't passed yet." };
  const { data: row } = await c.supabase.from("content_campaigns").select("status").eq("id", id).eq("brand_id", c.profile.id).maybeSingle<{ status: string }>();
  if (!row) return { error: "That item no longer exists." };
  if (row.status === "sent") return { error: "This has already gone out." };
  const { data, error } = await c.supabase
    .from("content_campaigns")
    // A failed campaign that gets a new date is back on the plan.
    .update({ start_at: start.toISOString(), status: row.status === "failed" ? "scheduled" : row.status, updated_at: new Date().toISOString() })
    .eq("id", id)
    .eq("brand_id", c.profile.id)
    .select(PLANNER_COLUMNS)
    .single<PlannerRow>();
  if (error || !data) return { error: dbError(error?.message) };
  revalidatePath(PATH);
  return { item: plannerItem(data) };
}

export async function deleteContentCampaign(id: string): Promise<{ ok: true } | { error: string }> {
  const c = await ctx();
  if ("error" in c) return { error: c.error };
  const { data, error } = await c.supabase.from("content_campaigns").delete().eq("id", id).eq("brand_id", c.profile.id).select("id");
  if (error) return { error: dbError(error.message) };
  if (!data?.length) return { error: "That item no longer exists." };
  revalidatePath(PATH);
  return { ok: true };
}

/** "Approve": the content is reviewed; a draft becomes scheduled for its date. */
export async function approveContentCampaign(id: string): Promise<CsResult> {
  const c = await ctx();
  if ("error" in c) return { error: c.error };
  const { data: row } = await c.supabase.from("content_campaigns").select("status").eq("id", id).eq("brand_id", c.profile.id).maybeSingle<{ status: string }>();
  if (!row) return { error: "That item no longer exists." };
  const { data, error } = await c.supabase
    .from("content_campaigns")
    .update({ ready: true, status: row.status === "draft" ? "scheduled" : row.status, updated_at: new Date().toISOString() })
    .eq("id", id)
    .eq("brand_id", c.profile.id)
    .select(PLANNER_COLUMNS)
    .single<PlannerRow>();
  if (error || !data) return { error: dbError(error?.message) };
  revalidatePath(PATH);
  return { item: plannerItem(data) };
}

// ---------------------------------------------------------------------------
// AI planning: "Plan next week", "Fill empty days", or the brand's own request.
// The AI suggests drafts; they land on the calendar as "Draft · needs review".
// Free, like the in-field writing help, with a daily cap.
// ---------------------------------------------------------------------------

const PLAN_TOOL = "content_plan";
const PLAN_DAILY_LIMIT = 20;
const PLAN_DAYS = 21;
const PLAN_CHANNELS: CsChannel[] = ["email", "social", "whatsapp", "push"];

export interface AiPlanInput {
  prompt: string;
  /** The viewer's local date, YYYY-MM-DD. */
  today: string;
  /** new Date().getTimezoneOffset() in the viewer's browser (minutes; UTC = local + offset). */
  tzOffset: number;
}

export type AiPlanResult = { items: CsItem[] } | { error: string };

export async function planContentWithAi(input: AiPlanInput): Promise<AiPlanResult> {
  const c = await ctx();
  if ("error" in c) return { error: c.error };
  const prompt = String(input.prompt ?? "").trim().slice(0, 400) || "Plan next week";
  const today = /^\d{4}-\d{2}-\d{2}$/.test(String(input.today)) ? String(input.today) : new Date().toISOString().slice(0, 10);
  const tz = Number.isFinite(Number(input.tzOffset)) ? Math.max(-900, Math.min(900, Number(input.tzOffset))) : 0;

  // The local AI Studio demo (/zz-ai-studio, dev only) plans without an AI provider.
  const demo = await isStudioDemo();
  const settings = await getPlatformSettings();
  const admin = createAdminClient();
  if (!demo) {
    const avail = aiAvailability(settings, "text");
    if (!avail.ok) return { error: avail.reason ?? "AI isn't available right now." };
    const since = new Date(Date.now() - 86_400_000).toISOString();
    const { count } = await admin.from("ai_usage_logs").select("id", { count: "exact", head: true }).eq("profile_id", c.profile.id).like("tool", `${PLAN_TOOL}.%`).gte("created_at", since);
    if ((count ?? 0) >= PLAN_DAILY_LIMIT) return { error: `You've planned with AI ${PLAN_DAILY_LIMIT} times today. Please try again tomorrow.` };
  }

  // What's already planned, so the AI fills gaps instead of piling onto busy days.
  const [ty, tmo, td] = today.split("-").map(Number);
  const localMidnightUtc = Date.UTC(ty, tmo - 1, td) + tz * 60_000;
  const { data: existing } = await c.supabase
    .from("content_campaigns")
    .select("name, channel, start_at")
    .eq("brand_id", c.profile.id)
    .gte("start_at", new Date(localMidnightUtc).toISOString())
    .lte("start_at", new Date(localMidnightUtc + PLAN_DAYS * 86_400_000).toISOString())
    .order("start_at")
    .limit(60);
  const toLocal = (iso: string) => new Date(new Date(iso).getTime() - tz * 60_000).toISOString().slice(0, 16).replace("T", " ");
  const planned = ((existing ?? []) as { name: string; channel: string; start_at: string }[]).map((r) => `- ${toLocal(r.start_at)} · ${r.channel} · ${r.name}`).join("\n");

  const brand = c.profile.business_name || c.profile.full_name || "the brand";
  const system = [
    "You are BrandGills' content planner. BrandGills is a marketing platform for brands (retail, beauty, food, lifestyle) in India and the Gulf.",
    "Plan marketing content for the brand on its content calendar. Reply with JSON only: an array of 3 to 6 objects, no prose, no markdown.",
    'Each object: {"name": short title (max 60 chars), "channel": one of "email" | "social" | "whatsapp" | "push", "date": "YYYY-MM-DD", "time": "HH:MM" (24-hour, the brand\'s local time), "brief": one or two sentences on what the content says (max 300 chars)}.',
    `Dates must be between ${today} and ${PLAN_DAYS} days after it. Spread items over different days and channels, avoid days that are already busy, and pick sensible local send times (for example email in the morning, WhatsApp and social in the evening).`,
    "Use festivals, seasons and occasions near those dates when they fit. Never invent prices, discount codes, product names or statistics; use a [placeholder] in square brackets where a detail is needed.",
    "Write in the language the request is written in (English, Hindi or Hinglish); default to English.",
  ].join("\n");
  const userPrompt = [`Brand: ${brand}`, `Today: ${today}`, planned ? `Already planned:\n${planned}` : "Nothing is planned yet.", `Request: ${prompt}`].join("\n\n");

  const tool = `${PLAN_TOOL}.${c.profile.account_type}`;
  let raw = "";
  if (demo) raw = (await import("@/lib/demo/studio-ai")).demoContentPlan(today, prompt);
  else try {
    const res = await generateText(settings, system, userPrompt);
    raw = res.text;
    await admin.from("ai_usage_logs").insert({ profile_id: c.profile.id, tool, provider: settings.ai.provider, model: res.model, credits_used: 0, tokens_used: res.tokens, status: "success" });
  } catch (e) {
    await admin.from("ai_usage_logs").insert({ profile_id: c.profile.id, tool, provider: settings.ai.provider, model: null, credits_used: 0, status: "failed" });
    const msg = e instanceof Error ? e.message : "";
    if (/quota|billing|rate.?limit|exceeded|resource.?exhausted|429/i.test(msg)) return { error: "AI has reached its usage limit for now. Please try again later." };
    if (/high demand|overloaded|unavailable|503/i.test(msg)) return { error: "The AI is busy right now. Please try again in a minute." };
    return { error: "Couldn't plan this time. Please try again." };
  }

  // The answer should be a JSON array; take the first [...] block in case it came wrapped.
  let ideas: unknown[] = [];
  try {
    const start = raw.indexOf("[");
    const end = raw.lastIndexOf("]");
    const parsed: unknown = JSON.parse(start >= 0 && end > start ? raw.slice(start, end + 1) : raw);
    if (Array.isArray(parsed)) ideas = parsed;
  } catch {
    return { error: "The AI's plan came back in an odd shape. Please try again." };
  }

  const lastDay = localMidnightUtc + (PLAN_DAYS + 1) * 86_400_000;
  const rows = ideas
    .slice(0, 6)
    .map((x) => {
      const o = (x ?? {}) as Record<string, unknown>;
      const name = String(o.name ?? "").trim().replace(/\s+/g, " ").slice(0, 120);
      const channel = PLAN_CHANNELS.includes(o.channel as CsChannel) ? (o.channel as CsChannel) : null;
      const date = /^\d{4}-\d{2}-\d{2}$/.test(String(o.date)) ? String(o.date).split("-").map(Number) : null;
      const time = /^\d{1,2}:\d{2}$/.test(String(o.time)) ? String(o.time).split(":").map(Number) : [10, 0];
      if (!name || !channel || !date) return null;
      const at = Date.UTC(date[0], date[1] - 1, date[2], Math.min(23, time[0]), Math.min(59, time[1])) + tz * 60_000;
      if (!Number.isFinite(at) || at < Date.now() || at > lastDay) return null;
      return { brand_id: c.profile.id, created_by: c.personId, channel, name, brief: String(o.brief ?? "").trim().slice(0, 2000) || null, status: "draft", ready: false, start_at: new Date(at).toISOString() };
    })
    .filter((r): r is NonNullable<typeof r> => !!r);
  if (!rows.length) return { error: "The AI didn't suggest anything usable. Try a more specific request, like “Plan 3 WhatsApp posts for Christmas week”." };

  const { data, error } = await c.supabase.from("content_campaigns").insert(rows).select(PLANNER_COLUMNS);
  if (error) return { error: dbError(error.message) };
  revalidatePath(PATH);
  return { items: ((data ?? []) as PlannerRow[]).map(plannerItem) };
}
