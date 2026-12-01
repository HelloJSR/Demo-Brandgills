"use server";

import { randomUUID } from "crypto";
import { revalidatePath } from "next/cache";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { createAdminClient } from "@/lib/supabase/admin";
import { getPlatformSettings } from "@/lib/platform-settings";
import { getFeatureConfig, pageAccess } from "@/lib/features";
import { aiAvailability, checkVideo, downloadVideo, generateImage, generateText, imageProviderOf, startVideo, videoProviderOf } from "@/lib/ai";
import { cleanVoice, freeLeft, getAiAllowance, getBrandVoice, portalOf, voiceInstruction, type BrandVoice } from "@/lib/ai-studio";
import { AI_LENGTHS, AI_PLATFORMS, AI_TONES, AI_TOOLS, aiToolFeatureKey, featureCost, type AiTool, type FeaturePortal, type PlatformSettings, type Profile } from "@brandgills/shared";
import { setupPending } from "@/lib/setup-pending";
import { parseCampaignPlan, type AiCampaignPlan } from "@/lib/ai-plan";

export type AiGenerateState =
  | {
      error?: string;
      text?: string;
      image?: string;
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
  if (studio.state !== "open") return { error: "Unlock the AI Content Studio first." };

  const featureKey = aiToolFeatureKey(portal, tool.id);
  const feature = await getFeatureConfig(featureKey, profile.id);
  if (feature?.mode === "off") return { error: `${tool.title} is turned off by BrandGills.` };
  const avail = aiAvailability(settings, tool.kind);
  if (!avail.ok) return { error: avail.reason ?? "This AI tool isn't available right now." };

  const allowance = await getAiAllowance(profile, settings);
  const left = freeLeft(allowance);
  const cost = left === null || left > 0 ? 0 : featureCost(feature);

  const admin = createAdminClient();
  if (cost > 0) {
    const { error } = await admin.rpc("unlock_access", { p_profile: profile.id, p_rule: featureKey, p_target: randomUUID(), p_cost: cost });
    if (error) {
      return { error: /insufficient_credits/.test(error.message) ? `You need ${cost} credits for this — top up from Wallet.` : error.message };
    }
  }

  const provider = tool.kind === "image" ? imageProviderOf(settings) : tool.kind === "video" ? (videoProviderOf(settings) === "kling" ? "kling" : "gemini") : settings.ai.provider;
  const log = (row: Record<string, unknown>) =>
    admin
      .from("ai_usage_logs")
      .insert({ profile_id: profile.id, tool: `${portal}.${tool.id}`, provider, prompt, ...row })
      .then(({ error }) => {
        // Before migration 0038 the prompt/output/error columns don't exist —
        // still record the usage itself.
        if (error) return admin.from("ai_usage_logs").insert({ profile_id: profile.id, tool: `${portal}.${tool.id}`, provider, model: row.model, credits_used: row.credits_used, tokens_used: row.tokens_used, status: row.status });
      });

  return { profile, portal, tool, settings, cost, nextFree: left === null ? null : Math.max(0, left - 1), admin, log };
}

/** The brand's voice as AI instructions ("" for creators or when none is saved). */
async function brandVoiceLines(run: AiRun): Promise<string> {
  if (run.portal !== "brand") return "";
  const name = run.profile.business_name || run.profile.full_name || "";
  return voiceInstruction(name, await getBrandVoice(run.profile.id));
}

async function failRun(run: AiRun, e: unknown): Promise<{ error: string }> {
  const message = e instanceof Error ? e.message : "The AI provider failed.";
  if (run.cost > 0) await refund(run.profile.id, run.tool.title, run.cost);
  await run.log({ model: null, credits_used: 0, status: "failed", error: message.slice(0, 500) });
  return { error: `${friendlyError(message)}${run.cost > 0 ? " Your credits were refunded." : ""}` };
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

  const begun = await beginAiRun(toolId, prompt);
  if ("error" in begun) return { error: begun.error };
  const run = begun;
  const { profile, portal, tool, settings, cost, nextFree, admin, log } = run;
  const provider = tool.kind === "image" ? imageProviderOf(settings) : tool.kind === "video" ? (videoProviderOf(settings) === "kling" ? "kling" : "gemini") : settings.ai.provider;

  const brief = tool.instruction ? `${tool.instruction} ${prompt}` : prompt;
  try {
    if (tool.kind === "video") {
      const job = await startVideo(settings, brief);
      const { data, error } = await admin
        .from("ai_usage_logs")
        .insert({ profile_id: profile.id, tool: `${portal}.${tool.id}`, provider, model: job.model, prompt, credits_used: cost, status: "pending", output: job.operation })
        .select("id")
        .single();
      if (error || !data) throw new Error(setupPending("AI video history isn't set up yet (run migration 0038)."));
      return { videoJob: data.id as string, charged: cost, freeLeft: nextFree, at: Date.now() };
    }

    if (tool.kind === "image") {
      const img = await generateImage(settings, brief);
      // Keep a copy so it shows up in history; the data URL still works if storage fails.
      const stored = img.src.startsWith("data:") ? await storeDataUrl(profile.id, img.src) : null;
      await log({ model: img.model, credits_used: cost, status: "success", output: stored ?? "[image]" });
      revalidatePath(`/${portal}/ai-studio`, "layout");
      return { image: stored ?? img.src, charged: cost, freeLeft: nextFree, at: Date.now() };
    }

    const system = [
      "You are BrandGills' AI marketing assistant for influencers and brands.",
      tool.instruction,
      platform ? `Platform: ${platform}.` : "",
      tone ? `Tone: ${tone}.` : "",
      length ? `Length: ${length}.` : "",
      await brandVoiceLines(run),
      "Reply with the content only — no preamble.",
    ]
      .filter(Boolean)
      .join("\n");
    const res = await generateText(settings, system, prompt);
    if (!res.text) throw new Error("The AI returned an empty answer — try rephrasing.");
    await log({ model: res.model, credits_used: cost, tokens_used: res.tokens, status: "success", output: res.text });
    revalidatePath(`/${portal}/ai-studio`, "layout");
    return { text: res.text, charged: cost, freeLeft: nextFree, at: Date.now() };
  } catch (e) {
    return failRun(run, e);
  }
}

// ---------------------------------------------------------------------------
// AI Studio extras: rework a result, plan a campaign, Library and brand voice.
// ---------------------------------------------------------------------------

export type AiRefineHow = "shorter" | "longer" | "fun" | "professional" | "emoji" | "arabic" | "hinglish";
const REFINE: Record<AiRefineHow, string> = {
  shorter: "Make it noticeably shorter and punchier. Keep the key message and the call to action.",
  longer: "Make it a little longer with more useful, relevant detail. Don't invent prices, dates or names.",
  fun: "Make it more playful and fun, with a lighter tone.",
  professional: "Make it polished and professional. Remove slang and most emoji.",
  emoji: "Add a few fitting emoji. Change nothing else.",
  arabic: "Translate it into natural Modern Standard Arabic, keeping the same meaning and line breaks.",
  hinglish: "Rewrite it in natural Hinglish (Hindi written in Latin letters, mixed with English), keeping the same meaning.",
};

export type AiTextResult = { text: string; charged: number; freeLeft: number | null } | { error: string };

/** Reworks one result ("Shorter", "Arabic"…). Counts as one use of the same tool. */
export async function refineAiText(toolId: string, text: string, how: AiRefineHow): Promise<AiTextResult> {
  const current = String(text ?? "").trim();
  if (current.length < 2) return { error: "There's nothing to rework yet." };
  if (current.length > 6000) return { error: "That text is too long to rework." };
  if (!(how in REFINE)) return { error: "Unknown change." };
  const begun = await beginAiRun(toolId, `[${how}] ${current.slice(0, 1900)}`);
  if ("error" in begun) return begun;
  const run = begun;
  if (run.tool.kind !== "text") return failRun(run, new Error("Only text can be reworked."));
  try {
    const system = [
      "You are BrandGills' AI marketing assistant. Rework the content the user sends.",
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
  const goal = clipStr(input.goal, 160);
  const product = clipStr(input.product, 160);
  const audience = clipStr(input.audience, 200);
  const days = [7, 14, 30].includes(Number(input.days)) ? Number(input.days) : 14;
  if (goal.length < 3) return { error: "Tell the AI the goal of the campaign." };
  const brief = `Goal: ${goal}\nWhat we sell: ${product || "not given"}\nAudience: ${audience || "not given"}\nLength: ${days} days`;
  const begun = await beginAiRun("ideas", brief);
  if ("error" in begun) return begun;
  const run = begun;
  const planDays = Math.min(days, 14);
  try {
    const system = [
      "You are BrandGills' AI campaign planner for brands that work with influencers.",
      "Plan a social media campaign for the brief. Be specific to the business; no generic filler.",
      await brandVoiceLines(run),
      `Reply with JSON only, exactly this shape: {"ideas":[{"title":"","detail":""}],"persona":{"name":"","age":"","summary":"","activeTimes":""},"pillars":[{"name":"","share":0}],"schedule":[{"day":1,"platform":"Instagram","format":"Reel","time":"8 am","topic":""}],"tips":[""]}.`,
      `Give 3 ideas (detail under 30 words), 3 pillars whose shares add up to 100, a schedule for days 1 to ${planDays} with 1 or 2 posts on most days (platforms: Instagram, TikTok, Facebook, LinkedIn, YouTube), and 4 short engagement tips.`,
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

/** Saves the brand voice the AI writes in. Needs migration 0099. */
export async function saveBrandVoice(input: BrandVoice): Promise<{ voice: BrandVoice } | { error: string }> {
  const profile = await getCurrentProfile();
  if (portalOf(profile) !== "brand") return { error: "Brand voice is for brand accounts." };
  const voice = cleanVoice(input);
  if (!voice.voice) return { error: "Describe how your brand sounds." };
  const { data, error } = await createAdminClient().from("brand_profiles").update({ ai_voice: voice }).eq("profile_id", profile.id).select("profile_id");
  if (error) return { error: setupPending("Saving the brand voice needs migration 0099_ai_studio.sql.") };
  if (!data?.length) return { error: "Finish your brand profile first, then save the voice." };
  revalidatePath("/brand/ai-studio", "layout");
  return { voice };
}

const MEDIA_BUCKET = "ai-media";

// What the user sees when a provider fails. The raw provider message (with
// its links and model names) stays in ai_usage_logs for Admin → AI Usage.
function friendlyError(raw: string): string {
  // Includes the provider's own account running dry (Kling: "Account balance not enough") —
  // that's BrandGills' balance with the provider, not the user's credits.
  if (/quota|billing|rate.?limit|exceeded|resource.?exhausted|429|balance|insufficient|not enough|arrear|payment required|402|no credits remaining|add credits/i.test(raw)) {
    return "This AI tool has reached its usage limit for now. Please try again later — BrandGills has been notified.";
  }
  if (/high demand|overloaded|unavailable|try again later|503/i.test(raw)) return "The AI is busy right now. Please try again in a minute.";
  if (/safety|blocked|policy|filtered|responsible/i.test(raw)) return "That request was blocked by the AI's safety filters — try describing it differently.";
  if (/api key|permission|unauthori[sz]ed|401|403/i.test(raw)) return "The AI service isn't set up correctly yet. BrandGills has been notified.";
  // A retired or misspelt model name (e.g. an old Veo preview): the admin has to pick a current one.
  if (/not found|not supported|no longer available|does not exist|unknown model|model_not_found|deprecated/i.test(raw)) {
    return "This AI model isn't available any more. BrandGills needs to pick a current model (Admin → AI Usage → Settings).";
  }
  if (raw.length > 160 || /https?:\/\//.test(raw)) return "Couldn't generate this time. Please try again.";
  return `Couldn't generate: ${raw}`;
}

const VIDEO_GIVE_UP_MS = 20 * 60_000;

// Refund — the user shouldn't pay for a generation that didn't happen.
async function refund(profileId: string, title: string, amount: number) {
  await createAdminClient().from("credit_transactions").insert({
    profile_id: profileId,
    type: "ai_refund",
    description: `Refund: ${title} generation failed`,
    amount,
    direction: "credit",
  });
}

/** Saves generated media to the public ai-media bucket; null when storage isn't set up. */
async function storeMedia(profileId: string, bytes: ArrayBuffer | Buffer, contentType: string, ext: string): Promise<string | null> {
  const admin = createAdminClient();
  const path = `${profileId}/${randomUUID()}.${ext}`;
  const { error } = await admin.storage.from(MEDIA_BUCKET).upload(path, bytes, { contentType, upsert: false });
  if (error) return null;
  return admin.storage.from(MEDIA_BUCKET).getPublicUrl(path).data.publicUrl;
}

async function storeDataUrl(profileId: string, dataUrl: string): Promise<string | null> {
  const m = /^data:(image\/(png|jpeg|webp));base64,(.+)$/.exec(dataUrl);
  if (!m) return null;
  return storeMedia(profileId, Buffer.from(m[3], "base64"), m[1], m[2] === "jpeg" ? "jpg" : m[2]);
}

export type AiVideoStatus = { state: "running" } | { state: "done"; video: string } | { state: "failed"; error: string };

// Polled by the studio while a video renders. Finishing is idempotent: only
// the call that flips the row out of "pending" stores the result or refunds.
export async function checkAiVideo(jobId: string): Promise<AiVideoStatus> {
  const profile = await getCurrentProfile();
  const admin = createAdminClient();
  const { data: row } = await admin
    .from("ai_usage_logs")
    .select("id, tool, status, output, error, credits_used, created_at")
    .eq("id", jobId)
    .eq("profile_id", profile.id)
    .maybeSingle();
  if (!row) return { state: "failed", error: "Video job not found." };
  if (row.status === "success") return { state: "done", video: row.output as string };
  if (row.status === "failed") return { state: "failed", error: (row.error as string) || "The video couldn't be generated." };

  const title = AI_TOOLS.find((t) => (row.tool as string).endsWith(`.${t.id}`))?.title ?? "AI video";
  const tooOld = () => Date.now() - new Date(row.created_at as string).getTime() > VIDEO_GIVE_UP_MS;
  const fail = async (message: string): Promise<AiVideoStatus> => {
    const { data: flipped } = await admin
      .from("ai_usage_logs")
      .update({ status: "failed", error: message.slice(0, 500), credits_used: 0 })
      .eq("id", row.id)
      .eq("status", "pending")
      .select("id");
    const charged = Number(row.credits_used) || 0;
    if (flipped?.length && charged > 0) await refund(profile.id, title, charged);
    return { state: "failed", error: `${friendlyError(message)}${charged > 0 ? " Your credits were refunded." : ""}` };
  };

  try {
    const status = await checkVideo(row.output as string);
    if (status.state === "running") return tooOld() ? fail("The video took too long.") : { state: "running" };
    if (status.state === "failed") return fail(status.error);

    const url = await storeMedia(profile.id, await downloadVideo(status.uri), "video/mp4", "mp4");
    if (!url) return fail(setupPending("Couldn't save the video (AI media storage isn't set up — run migration 0038)."));
    const { data: flipped } = await admin.from("ai_usage_logs").update({ status: "success", output: url }).eq("id", row.id).eq("status", "pending").select("id");
    if (!flipped?.length) {
      // Another poll finished it first — use its copy.
      const { data: done } = await admin.from("ai_usage_logs").select("output").eq("id", row.id).maybeSingle();
      return { state: "done", video: (done?.output as string) ?? url };
    }
    revalidatePath(`/${portalOf(profile)}/ai-studio`, "layout");
    return { state: "done", video: url };
  } catch (e) {
    // A network hiccup while polling — keep waiting rather than failing the job.
    return tooOld() ? fail(e instanceof Error ? e.message : "The video failed.") : { state: "running" };
  }
}
