"use server";

import { randomUUID } from "crypto";
import { revalidatePath } from "next/cache";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { createAdminClient } from "@/lib/supabase/admin";
import { getPlatformSettings } from "@/lib/platform-settings";
import { getFeatureConfig, pageAccess } from "@/lib/features";
import { aiAvailability, generateImage, generateText, imageProviderOf, startVideo, videoJobProvider, videoProviderOf, type RefImage } from "@/lib/ai";
import { cleanVoice, freeLeft, getAiAllowance, getAiMedia, getBrandVoice, monthStartIso, portalOf, voiceInstruction, withoutFreeTools, type AiMediaPage, type AiMediaQuery, type BrandVoice } from "@/lib/ai-studio";
import { AI_JOB_COLS, friendlyError, refundAi, settleVideoJob, storeImage, type AiJobRow, type AiVideoStatus } from "@/lib/ai-jobs";
import { AI_LENGTHS, AI_PLATFORMS, AI_TONES, AI_TOOLS, aiToolFeatureKey, featureCost, type AiTool, type FeaturePortal, type PlatformSettings, type Profile } from "@brandgills/shared";
import { setupPending } from "@/lib/setup-pending";
import { parseCampaignPlan, type AiCampaignPlan } from "@/lib/ai-plan";
import { isStudioDemo } from "@/lib/demo/guard";
import { personaSystem } from "@/lib/ai-persona";

// The local AI Studio demo (/zz-ai-studio, dev only) answers every action here from
// lib/demo/studio-ai.ts: no AI provider, no credits, nothing written to Supabase.
const demoAi = () => import("@/lib/demo/studio-ai");

export type AiGenerateState =
  | {
      error?: string;
      text?: string;
      image?: string;
      /** The image's Library row (ai_usage_logs id), so it can be removed right away. */
      logId?: string;
      /** Video job id (ai_usage_logs row) to poll with checkAiVideo. */
      videoJob?: string;
      charged?: number;
      /** Free generations left this month after this one (null = unlimited). */
      freeLeft?: number | null;
      at?: number;
    }
  | undefined;

const pick = <T extends readonly string[]>(list: T, v: FormDataEntryValue | null): T[number] | null =>
  (list as readonly string[]).includes(String(v)) ? (String(v) as T[number]) : null;

// Everything a paid AI use needs once it has passed the checks and been charged.
interface AiRun {
  profile: Profile;
  portal: FeaturePortal;
  tool: AiTool;
  settings: PlatformSettings;
  cost: number;
  nextFree: number | null;
  admin: ReturnType<typeof createAdminClient>;
  /** The ai_usage_logs row holding this use's place in the allowance (null before migration 0038). */
  heldId: string | null;
  provider: string;
  /** Records the use in ai_usage_logs (prompt as given). */
  log: (row: Record<string, unknown>) => PromiseLike<unknown>;
}

// The checks every AI use runs, in order: the ones that can fail for free first,
// then the charge (free monthly allowance first, then the tool's price in credits).
async function beginAiRun(toolId: string, prompt: string): Promise<AiRun | { error: string }> {
  const profile = await getCurrentProfile();
  const portal = portalOf(profile);
  const tool = AI_TOOLS.find((t) => t.id === toolId && t.portals.includes(portal));
  if (!tool) return { error: "Unknown AI tool." };

  const settings = await getPlatformSettings();
  const studio = await pageAccess(profile.id, `${portal}.ai_studio`);
  if (studio.state !== "open") return { error: "Unlock Marketing first." };

  const featureKey = aiToolFeatureKey(portal, tool.id);
  const feature = await getFeatureConfig(featureKey, profile.id);
  if (feature?.mode === "off") return { error: `${tool.title} is turned off by BrandGills.` };
  const avail = aiAvailability(settings, tool.kind);
  if (!avail.ok) return { error: avail.reason ?? "This AI tool isn't available right now." };

  const allowance = await getAiAllowance(profile, settings);
  const admin = createAdminClient();
  const provider = tool.kind === "image" ? imageProviderOf(settings) : tool.kind === "video" ? (videoProviderOf(settings) === "kling" ? "kling" : "gemini") : settings.ai.provider;
  const toolName = `${portal}.${tool.id}`;

  // Hold this use's place in the month first ("pending"), then count the uses up to and
  // including it. Uses started at the same moment (several tabs) each get their own
  // place, so only as many as the allowance allows are free. Before migration 0038
  // ("pending" not allowed yet) this falls back to the plain count.
  const { data: held } = await admin
    .from("ai_usage_logs")
    .insert({ profile_id: profile.id, tool: toolName, provider, prompt, credits_used: 0, status: "pending" })
    .select("id, created_at")
    .maybeSingle();
  const heldId = (held?.id as string | undefined) ?? null;
  let left = freeLeft(allowance);
  if (held && allowance.limit !== null) {
    const { count } = await withoutFreeTools(admin.from("ai_usage_logs").select("id", { count: "exact", head: true }).eq("profile_id", profile.id).in("status", ["success", "pending"]))
      .gte("created_at", monthStartIso())
      .lte("created_at", held.created_at as string);
    if (count !== null) left = Math.max(0, allowance.limit - (count - 1));
  }
  const cost = left === null || left > 0 ? 0 : featureCost(feature);
  const release = async (error: string) => {
    if (heldId) await admin.from("ai_usage_logs").update({ status: "failed", credits_used: 0, error: error.slice(0, 500) }).eq("id", heldId);
  };

  if (cost > 0) {
    const { error } = await admin.rpc("unlock_access", { p_profile: profile.id, p_rule: featureKey, p_target: randomUUID(), p_cost: cost });
    if (error) {
      await release(error.message);
      return { error: /insufficient_credits/.test(error.message) ? `You need ${cost} credits for this — top up from Wallet.` : error.message };
    }
    if (heldId) await admin.from("ai_usage_logs").update({ credits_used: cost }).eq("id", heldId);
  }

  const log = (row: Record<string, unknown>) =>
    heldId
      ? admin.from("ai_usage_logs").update(row).eq("id", heldId)
      : admin
          .from("ai_usage_logs")
          .insert({ profile_id: profile.id, tool: toolName, provider, prompt, ...row })
          .then(({ error }) => {
            // Before migration 0038 the prompt/output/error columns don't exist —
            // still record the usage itself.
            if (error) return admin.from("ai_usage_logs").insert({ profile_id: profile.id, tool: toolName, provider, model: row.model, credits_used: row.credits_used, tokens_used: row.tokens_used, status: row.status });
          });

  return { profile, portal, tool, settings, cost, nextFree: left === null ? null : Math.max(0, left - 1), admin, heldId, provider, log };
}

/** The brand's voice as AI instructions ("" for creators or when none is saved). */
async function brandVoiceLines(run: AiRun): Promise<string> {
  if (run.portal !== "brand") return "";
  const name = run.profile.business_name || run.profile.full_name || "";
  return voiceInstruction(name, await getBrandVoice(run.profile.id));
}

/** `withPicture`: the person sent a photo, so a safety stop is explained as being about the photo. */
async function failRun(run: AiRun, e: unknown, withPicture = false): Promise<{ error: string }> {
  const message = e instanceof Error ? e.message : "The AI provider failed.";
  console.warn(`[ai] ${run.portal}.${run.tool.id} failed: ${message.slice(0, 500)}`);
  if (run.cost > 0) await refundAi(run.profile.id, run.tool.title, run.cost);
  await run.log({ model: null, credits_used: 0, status: "failed", error: message.slice(0, 500) });
  return { error: `${friendlyError(message, withPicture)}${run.cost > 0 ? " Your credits were refunded." : ""}` };
}

// ---------------------------------------------------------------------------
// A starting picture: uploaded with the prompt ("ref"), or one of the user's own
// Library images ("refId"). Checked before anything is charged.
// ---------------------------------------------------------------------------

const REF_MAX_BYTES = 10 * 1024 * 1024;
const REF_TYPES = /^image\/(jpeg|png|webp)$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NO_LIBRARY_PICTURE = "That picture isn't in your Library any more. Pick another one.";

/** A stored Library picture as bytes: our own copy (storage link) or the image kept in the log. */
async function refFromOutput(output: string): Promise<RefImage | { error: string }> {
  const inline = /^data:(image\/(?:jpeg|png|webp));base64,(.+)$/.exec(output);
  if (inline) return { mime: inline[1] as RefImage["mime"], data: inline[2] };
  if (!/^https:\/\//.test(output)) return { error: NO_LIBRARY_PICTURE };
  try {
    const res = await fetch(output, { signal: AbortSignal.timeout(30_000) });
    const type = (res.headers.get("content-type") ?? "").split(";")[0];
    if (!res.ok || !REF_TYPES.test(type)) return { error: NO_LIBRARY_PICTURE };
    const bytes = Buffer.from(await res.arrayBuffer());
    if (bytes.length > REF_MAX_BYTES) return { error: "That picture is over 10 MB. Pick a smaller one." };
    return { mime: type as RefImage["mime"], data: bytes.toString("base64") };
  } catch {
    return { error: "Couldn't open that picture. Please try again." };
  }
}

const isImageTool = (tool: unknown) => /\.(image|poster)$/.test(String(tool));

/** An uploaded picture's bytes after the type and size checks; null when none was sent. */
async function readRefFile(formData: FormData): Promise<RefImage | { error: string } | null> {
  const file = formData.get("ref");
  if (!(file instanceof File) || file.size === 0) return null;
  if (!REF_TYPES.test(file.type)) return { error: "Use a JPG, PNG or WebP picture." };
  if (file.size > REF_MAX_BYTES) return { error: "That picture is over 10 MB. Pick a smaller one." };
  return { mime: file.type as RefImage["mime"], data: Buffer.from(await file.arrayBuffer()).toString("base64") };
}

/** The starting picture sent with a generation, or null when there is none. */
async function readRefImage(formData: FormData): Promise<RefImage | { error: string } | null> {
  const file = await readRefFile(formData);
  if (file) return file;
  const id = String(formData.get("refId") ?? "");
  if (!id) return null;
  if (!UUID_RE.test(id)) return { error: NO_LIBRARY_PICTURE };
  const profile = await getCurrentProfile();
  const { data } = await createAdminClient().from("ai_usage_logs").select("tool, output, status").eq("id", id).eq("profile_id", profile.id).maybeSingle();
  if (!data?.output || data.status !== "success" || !isImageTool(data.tool)) return { error: NO_LIBRARY_PICTURE };
  return refFromOutput(data.output as string);
}

/** The demo's starting picture as a link to show (its Library pictures are drawings). */
async function readDemoRef(formData: FormData): Promise<string | { error: string } | null> {
  const file = await readRefFile(formData);
  if (file) return "error" in file ? file : `data:${file.mime};base64,${file.data}`;
  const id = String(formData.get("refId") ?? "");
  if (!id) return null;
  const { demoDb } = await import("@/lib/demo/store");
  const { data } = await demoDb().from("ai_usage_logs").select("tool, output, status").eq("id", id).maybeSingle();
  const row = data as { tool?: string; output?: string | null; status?: string } | null;
  return row?.output && row.status === "success" && isImageTool(row.tool) ? row.output : { error: NO_LIBRARY_PICTURE };
}

// One AI Content Studio generation. Order matters: every check that can fail
// for free runs first; credits are only taken right before the provider call
// and are refunded if the provider fails.
export async function generateAi(toolId: string, _prev: AiGenerateState, formData: FormData): Promise<AiGenerateState> {
  const prompt = String(formData.get("prompt") ?? "").trim();
  if (prompt.length < 3) return { error: "Describe what you want in a few words." };
  if (prompt.length > 2000) return { error: "Keep the description under 2,000 characters." };

  const platform = pick(AI_PLATFORMS, formData.get("platform"));
  const tone = pick(AI_TONES, formData.get("tone"));
  const length = pick(AI_LENGTHS, formData.get("length"));
  if (await isStudioDemo()) {
    const pic = await readDemoRef(formData);
    if (pic && typeof pic !== "string") return { error: pic.error };
    return (await demoAi()).demoGenerateAi(toolId, prompt, { platform, tone, length }, pic ?? undefined);
  }
  const ref = await readRefImage(formData);
  if (ref && "error" in ref) return { error: ref.error };

  const begun = await beginAiRun(toolId, prompt);
  if ("error" in begun) return { error: begun.error };
  const run = begun;
  const { profile, portal, tool, settings, cost, nextFree, admin, heldId, log } = run;

  const brief = tool.instruction ? `${tool.instruction} ${prompt}` : prompt;
  try {
    if (tool.kind === "video") {
      // With a picture, the video begins from it: say so, so the AI keeps what's in it.
      const job = await startVideo(settings, ref ? `Bring the attached picture to life as the first frame. ${brief}` : brief, ref ?? undefined);
      const jobProvider = videoJobProvider(job.operation);
      if (heldId) {
        const { error } = await admin.from("ai_usage_logs").update({ provider: jobProvider, model: job.model, output: job.operation }).eq("id", heldId);
        if (error) throw new Error("Couldn't keep track of the video job. Please try again.");
        return { videoJob: heldId, charged: cost, freeLeft: nextFree, at: Date.now() };
      }
      const { data, error } = await admin
        .from("ai_usage_logs")
        .insert({ profile_id: profile.id, tool: `${portal}.${tool.id}`, provider: jobProvider, model: job.model, prompt, credits_used: cost, status: "pending", output: job.operation })
        .select("id")
        .single();
      if (error || !data) throw new Error(setupPending("AI video history isn't set up yet (run migration 0038)."));
      return { videoJob: data.id as string, charged: cost, freeLeft: nextFree, at: Date.now() };
    }

    if (tool.kind === "image") {
      const img = await generateImage(settings, ref ? `Use the attached picture as the starting point. ${brief}` : brief, ref ?? undefined);
      // Keep our own copy so it stays in the Library (provider links expire). If storage
      // fails twice, the image itself is kept in the log so the Library still shows it.
      const stored = await storeImage(profile.id, img.src);
      await log({ model: img.model, credits_used: cost, status: "success", output: stored ?? img.src });
      const logId =
        heldId ??
        ((await admin.from("ai_usage_logs").select("id").eq("profile_id", profile.id).eq("tool", `${portal}.${tool.id}`).order("created_at", { ascending: false }).limit(1).maybeSingle()).data?.id as string | undefined);
      revalidatePath(`/${portal}/ai-studio`, "layout");
      return { image: stored ?? img.src, logId, charged: cost, freeLeft: nextFree, at: Date.now() };
    }

    const system = [
      personaSystem(profile, "content"),
      tool.instruction,
      platform ? `Platform: ${platform}.` : "",
      tone ? `Tone: ${tone}.` : "",
      length ? `Length: ${length}.` : "",
      await brandVoiceLines(run),
      ref ? "The user attached a picture: look at it closely and write about what it shows, together with their request." : "",
      "Reply with the content only — no preamble.",
    ]
      .filter(Boolean)
      .join("\n");
    const res = await generateText(settings, system, prompt, ref ?? undefined);
    if (!res.text) throw new Error("The AI returned an empty answer — try rephrasing.");
    await log({ model: res.model, credits_used: cost, tokens_used: res.tokens, status: "success", output: res.text });
    revalidatePath(`/${portal}/ai-studio`, "layout");
    return { text: res.text, charged: cost, freeLeft: nextFree, at: Date.now() };
  } catch (e) {
    return failRun(run, e, !!ref);
  }
}

// ---------------------------------------------------------------------------
// AI Studio extras: rework a result, plan a campaign, Library and brand voice.
// ---------------------------------------------------------------------------

export type AiRefineHow = "shorter" | "longer" | "fun" | "professional" | "emoji" | "arabic" | "hindi" | "hinglish";
const REFINE: Record<AiRefineHow, string> = {
  shorter: "Make it noticeably shorter and punchier. Keep the key message and the call to action.",
  longer: "Make it a little longer with more useful, relevant detail. Don't invent prices, dates or names.",
  fun: "Make it more playful and fun, with a lighter tone.",
  professional: "Make it polished and professional. Remove slang and most emoji.",
  emoji: "Add a few fitting emoji. Change nothing else.",
  arabic: "Translate it into natural Modern Standard Arabic, keeping the same meaning and line breaks.",
  hindi: "Translate it into natural, everyday Hindi in Devanagari script, keeping the same meaning and line breaks. Keep brand names, links and hashtags as they are.",
  hinglish: "Rewrite it in natural Hinglish (Hindi written in Latin letters, mixed with English), keeping the same meaning.",
};

export type AiTextResult = { text: string; charged: number; freeLeft: number | null } | { error: string };

/** Reworks one result ("Shorter", "Arabic"…). Counts as one use of the same tool. */
export async function refineAiText(toolId: string, text: string, how: AiRefineHow): Promise<AiTextResult> {
  const current = String(text ?? "").trim();
  if (current.length < 2) return { error: "There's nothing to rework yet." };
  if (current.length > 6000) return { error: "That text is too long to rework." };
  if (!(how in REFINE)) return { error: "Unknown change." };
  if (await isStudioDemo()) return (await demoAi()).demoRefineAiText(toolId, current, how);
  const begun = await beginAiRun(toolId, `[${how}] ${current.slice(0, 1900)}`);
  if ("error" in begun) return begun;
  const run = begun;
  if (run.tool.kind !== "text") return failRun(run, new Error("Only text can be reworked."));
  try {
    const system = [
      personaSystem(run.profile, "content"),
      "Rework the content the user sends.",
      REFINE[how],
      await brandVoiceLines(run),
      "Reply with the reworked content only — no preamble, no quotes.",
    ]
      .filter(Boolean)
      .join("\n");
    const res = await generateText(run.settings, system, current);
    if (!res.text) throw new Error("The AI returned an empty answer — try again.");
    await run.log({ model: res.model, credits_used: run.cost, tokens_used: res.tokens, status: "success", output: res.text });
    revalidatePath(`/${run.portal}/ai-studio`, "layout");
    return { text: res.text.trim(), charged: run.cost, freeLeft: run.nextFree };
  } catch (e) {
    return failRun(run, e);
  }
}

export interface AiPlanInput {
  goal: string;
  product: string;
  audience: string;
  days: number;
}

const clipStr = (v: unknown, n: number) => String(v ?? "").trim().slice(0, n);

/** Campaign assistant: ideas, audience, content pillars, a posting plan and tips. Uses the "Campaign ideas" tool's price. */
export async function planCampaign(input: AiPlanInput): Promise<{ plan: AiCampaignPlan; charged: number; freeLeft: number | null } | { error: string }> {
  if (await isStudioDemo()) return (await demoAi()).demoPlanCampaign(input);
  const goal = clipStr(input.goal, 160);
  const product = clipStr(input.product, 160);
  const audience = clipStr(input.audience, 200);
  const days = [7, 14, 30].includes(Number(input.days)) ? Number(input.days) : 14;
  if (goal.length < 3) return { error: "Tell the AI the goal of the campaign." };
  const brief = `Goal: ${goal}\nWhat we sell: ${product || "not given"}\nAudience: ${audience || "not given"}\nLength: ${days} days`;
  const begun = await beginAiRun("ideas", brief);
  if ("error" in begun) return begun;
  const run = begun;
  const planDays = days;
  try {
    const system = [
      personaSystem(run.profile, "content"),
      "Act as the campaign planner now.",
      "Plan a social media campaign for the brief. Be specific to the business; no generic filler.",
      await brandVoiceLines(run),
      `Reply with JSON only, exactly this shape: {"ideas":[{"title":"","detail":""}],"persona":{"name":"","age":"","summary":"","activeTimes":""},"pillars":[{"name":"","share":0}],"schedule":[{"day":1,"platform":"Instagram","format":"Reel","time":"8 am","topic":""}],"tips":[""]}.`,
      `Give 3 ideas (detail under 30 words), 3 pillars whose shares add up to 100, a schedule for every day from 1 to ${planDays} with 1 post on most days (2 on key days; topics under 12 words) (platforms: Instagram, TikTok, Facebook, LinkedIn, YouTube), and 4 short engagement tips.`,
    ]
      .filter(Boolean)
      .join("\n");
    const res = await generateText(run.settings, system, brief);
    const plan = parseCampaignPlan(res.text ?? "");
    if (!plan) throw new Error("The AI's plan came back incomplete — please try again.");
    await run.log({ model: res.model, credits_used: run.cost, tokens_used: res.tokens, status: "success", output: JSON.stringify(plan) });
    revalidatePath(`/${run.portal}/ai-studio`, "layout");
    return { plan, charged: run.cost, freeLeft: run.nextFree };
  } catch (e) {
    return failRun(run, e);
  }
}

/** Removes a creation from the user's AI Library (the use still counts). Needs migration 0099. */
export async function hideAiHistory(id: string): Promise<{ ok: true } | { error: string }> {
  if (await isStudioDemo()) return (await demoAi()).demoHideAiHistory(id);
  const profile = await getCurrentProfile();
  const { data, error } = await createAdminClient()
    .from("ai_usage_logs")
    .update({ hidden_at: new Date().toISOString() })
    .eq("id", String(id))
    .eq("profile_id", profile.id)
    .select("id");
  if (error) return { error: setupPending("Deleting from the Library needs migration 0099_ai_studio.sql.") };
  if (!data?.length) return { error: "That creation wasn't found." };
  revalidatePath(`/${portalOf(profile)}/ai-studio`, "layout");
  return { ok: true };
}

/** A page of the Library (images and videos) for its filters and "Show older". */
export async function listAiMedia(query: AiMediaQuery): Promise<AiMediaPage> {
  const clean: AiMediaQuery = {
    kind: query.kind === "image" || query.kind === "video" ? query.kind : "all",
    q: String(query.q ?? "").slice(0, 80),
    when: /^(any|7|30|\d{4}-\d{2})$/.test(String(query.when ?? "")) ? String(query.when) : "any",
    sort: query.sort === "old" ? "old" : "new",
    offset: Math.max(0, Math.min(100_000, Math.floor(Number(query.offset) || 0))),
  };
  if (await isStudioDemo()) return (await import("@/lib/demo/studio-env")).getAiMedia("", clean);
  const profile = await getCurrentProfile();
  return getAiMedia(profile.id, clean);
}

/**
 * Deletes creations from the Library (hidden, so the Usage numbers stay right), or with
 * restore = true puts them back (the Undo right after). Needs migration 0099.
 */
export async function setAiCreationsHidden(ids: string[], hidden: boolean): Promise<{ ok: true; count: number } | { error: string }> {
  const list = Array.from(new Set((Array.isArray(ids) ? ids : []).map(String))).slice(0, 200);
  if (!list.length) return { error: "Pick something first." };
  const at = hidden ? new Date().toISOString() : null;
  if (await isStudioDemo()) {
    const { demoDb } = await import("@/lib/demo/store");
    const { data } = await demoDb().from("ai_usage_logs").update({ hidden_at: at }).in("id", list).select("id");
    return { ok: true, count: (data as unknown[] | null)?.length ?? 0 };
  }
  const profile = await getCurrentProfile();
  const { data, error } = await createAdminClient().from("ai_usage_logs").update({ hidden_at: at }).in("id", list).eq("profile_id", profile.id).select("id");
  if (error) return { error: setupPending("Deleting from the Library needs migration 0099_ai_studio.sql.") };
  if (!data?.length) return { error: "That creation wasn't found." };
  revalidatePath(`/${portalOf(profile)}/ai-studio`, "layout");
  return { ok: true, count: data.length };
}

/** Saves the brand voice the AI writes in. Needs migration 0099. */
export async function saveBrandVoice(input: BrandVoice): Promise<{ voice: BrandVoice } | { error: string }> {
  const profile = await getCurrentProfile();
  if (portalOf(profile) !== "brand") return { error: "Brand voice is for brand accounts." };
  const voice = cleanVoice(input);
  if (!voice.voice) return { error: "Describe how your brand sounds." };
  if (await isStudioDemo()) return (await demoAi()).demoSaveBrandVoice(voice);
  const { data, error } = await createAdminClient().from("brand_profiles").update({ ai_voice: voice }).eq("profile_id", profile.id).select("profile_id");
  if (error) return { error: setupPending("Saving the brand voice needs migration 0099_ai_studio.sql.") };
  if (!data?.length) return { error: "Finish your brand profile first, then save the voice." };
  revalidatePath("/brand/ai-studio", "layout");
  return { voice };
}

export type { AiVideoStatus };

// Polled by the studio while a video renders (see lib/ai-jobs.ts: also finished on page
// load and by the daily cron, so a job nobody waits for still ends and is refunded).
export async function checkAiVideo(jobId: string): Promise<AiVideoStatus> {
  if (await isStudioDemo()) return { state: "failed", error: "AI video isn't in the demo." };
  const profile = await getCurrentProfile();
  const { data: row } = await createAdminClient().from("ai_usage_logs").select(AI_JOB_COLS).eq("id", String(jobId)).eq("profile_id", profile.id).maybeSingle();
  if (!row) return { state: "failed", error: "Video job not found." };
  const wasPending = row.status === "pending";
  const status = await settleVideoJob(row as AiJobRow);
  if (wasPending && status.state !== "running") revalidatePath(`/${portalOf(profile)}/ai-studio`, "layout");
  return status;
}
