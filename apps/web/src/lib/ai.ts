import { AI_TOOLS_LIVE } from "@/lib/ai-launch";
import type { AiToolKind, PlatformSettings } from "@brandgills/shared";

// AI provider calls for the AI Content Studio (server only). The provider and
// models come from Admin → AI Usage → settings; API keys are environment
// variables and never leave the server. Plain REST calls — no SDKs — so any
// of the three providers can be switched on by adding its key.

const TIMEOUT_MS = 90_000;
const GEMINI_TEXT_FALLBACK = "gemini-3.5-flash-lite";
// Text should come back in seconds. When Google's main Flash model is overloaded it
// sometimes never answers at all, so it gets this long before the lite model takes over
// (instead of the user waiting the full 90 seconds for an error).
const GEMINI_TEXT_FIRST_TRY_MS = 30_000;
const GEMINI_TEXT_FALLBACK_MS = 45_000;
// OpenAI / Claude get longer (a month's campaign plan is a long answer) before the
// Gemini lite model takes over.
const OTHER_TEXT_FIRST_TRY_MS = 60_000;

const TEXT_KEYS = {
  openai: "OPENAI_API_KEY",
  gemini: "GEMINI_API_KEY",
  anthropic: "ANTHROPIC_API_KEY",
} as const;

/**
 * The text provider and model to call: the one picked in Admin → AI Usage → settings,
 * or — when its key isn't set — Google's lite model if the Gemini key is there, so
 * text tools don't stop just because the picked provider isn't connected.
 */
function textRoute(settings: PlatformSettings): { provider: "openai" | "gemini" | "anthropic"; model: string } | null {
  const picked = (settings.ai.provider in TEXT_KEYS ? settings.ai.provider : "openai") as keyof typeof TEXT_KEYS;
  if (process.env[TEXT_KEYS[picked]]) return { provider: picked, model: settings.ai.text_model };
  if (process.env.GEMINI_API_KEY) return { provider: "gemini", model: GEMINI_TEXT_FALLBACK };
  return null;
}

export interface AiAvailability {
  ok: boolean;
  /** Why not, in words a user can read. */
  reason?: string;
}

/**
 * Can this kind of tool run right now in this deployment? Until AI is launched
 * (lib/ai-launch.ts) only the admin panel can use it (`forAdmin`).
 */
export function aiAvailability(settings: PlatformSettings, kind: AiToolKind, forAdmin = false): AiAvailability {
  if (!AI_TOOLS_LIVE && !forAdmin) return { ok: false, reason: "AI tools are coming soon." };
  if (!settings.ai.enabled) return { ok: false, reason: "AI tools are switched off by BrandGills." };
  if (kind === "text") return textRoute(settings) ? { ok: true } : { ok: false, reason: "The AI text provider isn't connected yet." };
  if (kind === "image") {
    const env = imageProviderOf(settings) === "openai" ? "OPENAI_API_KEY" : "GEMINI_API_KEY";
    return process.env[env] ? { ok: true } : { ok: false, reason: "The AI image provider isn't connected yet." };
  }
  const key = videoRoute(settings).provider === "kling" ? "KLING_API_KEY" : "GEMINI_API_KEY";
  return process.env[key] ? { ok: true } : { ok: false, reason: "The AI video provider isn't connected yet." };
}

async function postJson(url: string, headers: Record<string, string>, body: unknown, timeoutMs = TIMEOUT_MS): Promise<Record<string, unknown>> {
  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
  });
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    const err = json.error as { message?: string } | string | undefined;
    const message = typeof err === "string" ? err : err?.message;
    throw new Error(message || `AI provider returned ${res.status}`);
  }
  return json;
}

/** A picture the user gave the AI to start from: base64 bytes, no "data:" prefix. */
export interface RefImage {
  mime: "image/jpeg" | "image/png" | "image/webp";
  data: string;
}

export interface TextResult {
  text: string;
  tokens: number | null;
  model: string;
}

const isTimeout = (e: unknown) => e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError" || /timeout|aborted/i.test(e.message));
// Busy, rate-limited, retired model, or the provider's own server error: worth trying the lite model.
const RECOVERABLE =
  /high demand|overloaded|unavailable|try again later|no longer available|not found|not supported|resource.exhausted|quota|rate.?limit|server.?error|bad gateway|returned 5\d\d/i;
const BUSY = "The AI is very busy right now and didn't answer in time. Please try again in a minute.";

export async function generateText(settings: PlatformSettings, system: string, prompt: string, ref?: RefImage): Promise<TextResult> {
  const route = textRoute(settings);
  if (!route) throw new Error("The AI text provider isn't connected yet.");
  const { provider, model } = route;
  const first =
    provider === "anthropic"
      ? () => anthropicText(model, system, prompt, ref)
      : provider === "gemini"
        ? () => geminiText(model, system, prompt, model === GEMINI_TEXT_FALLBACK ? GEMINI_TEXT_FALLBACK_MS : GEMINI_TEXT_FIRST_TRY_MS, ref)
        : () => openaiText(model, system, prompt, ref);
  try {
    return await first();
  } catch (e) {
    // Google's bigger Flash models regularly answer "high demand", any provider can be
    // overloaded or slow, and older model names get retired — fall back to Google's lite
    // model (when its key is set) instead of failing the user's generation.
    const canFallBack = !!process.env.GEMINI_API_KEY && !(provider === "gemini" && model === GEMINI_TEXT_FALLBACK);
    if (!canFallBack || !(isTimeout(e) || RECOVERABLE.test(e instanceof Error ? e.message : ""))) throw isTimeout(e) ? new Error(BUSY) : e;
    try {
      return await geminiText(GEMINI_TEXT_FALLBACK, system, prompt, GEMINI_TEXT_FALLBACK_MS, ref);
    } catch (e2) {
      throw isTimeout(e2) ? new Error(BUSY) : e2;
    }
  }
}

/** Gemini's request parts: the picture first, then the words. */
const geminiParts = (prompt: string, ref?: RefImage) => [...(ref ? [{ inlineData: { mimeType: ref.mime, data: ref.data } }] : []), { text: prompt }];

async function geminiText(m: string, system: string, prompt: string, timeoutMs: number, ref?: RefImage): Promise<TextResult> {
  const json = await postJson(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(m)}:generateContent`,
    { "x-goog-api-key": process.env.GEMINI_API_KEY ?? "" },
    { systemInstruction: { parts: [{ text: system }] }, contents: [{ role: "user", parts: geminiParts(prompt, ref) }] },
    timeoutMs,
  );
  const parts = ((json.candidates as { content?: { parts?: { text?: string }[] } }[] | undefined)?.[0]?.content?.parts ?? []) as { text?: string }[];
  const usage = json.usageMetadata as { totalTokenCount?: number } | undefined;
  return { text: parts.map((p) => p.text ?? "").join("").trim(), tokens: usage?.totalTokenCount ?? null, model: m };
}

async function anthropicText(model: string, system: string, prompt: string, ref?: RefImage): Promise<TextResult> {
  const json = await postJson(
    "https://api.anthropic.com/v1/messages",
    { "x-api-key": process.env.ANTHROPIC_API_KEY ?? "", "anthropic-version": "2023-06-01" },
    // Room for a month's campaign plan (JSON); everyday texts are far shorter.
    {
      model,
      max_tokens: 4096,
      system,
      messages: [
        {
          role: "user",
          content: ref ? [{ type: "image", source: { type: "base64", media_type: ref.mime, data: ref.data } }, { type: "text", text: prompt }] : prompt,
        },
      ],
    },
    OTHER_TEXT_FIRST_TRY_MS,
  );
  const content = (json.content as { type: string; text?: string }[] | undefined) ?? [];
  const usage = json.usage as { input_tokens?: number; output_tokens?: number } | undefined;
  return {
    text: content
      .filter((c) => c.type === "text")
      .map((c) => c.text ?? "")
      .join("\n")
      .trim(),
    tokens: usage ? (usage.input_tokens ?? 0) + (usage.output_tokens ?? 0) : null,
    model,
  };
}

async function openaiText(model: string, system: string, prompt: string, ref?: RefImage): Promise<TextResult> {
  const json = await postJson(
    "https://api.openai.com/v1/chat/completions",
    { authorization: `Bearer ${process.env.OPENAI_API_KEY ?? ""}` },
    {
      model,
      messages: [
        { role: "system", content: system },
        { role: "user", content: ref ? [{ type: "text", text: prompt }, { type: "image_url", image_url: { url: `data:${ref.mime};base64,${ref.data}` } }] : prompt },
      ],
    },
    OTHER_TEXT_FIRST_TRY_MS,
  );
  const choice = (json.choices as { message?: { content?: string } }[] | undefined)?.[0];
  const usage = json.usage as { total_tokens?: number } | undefined;
  return { text: (choice?.message?.content ?? "").trim(), tokens: usage?.total_tokens ?? null, model };
}

export interface ImageResult {
  /** data: URL (base64 PNG) or a hosted URL, whichever the provider returns. */
  src: string;
  model: string;
}

/** Images: OpenAI for gpt-image / dall-e models, Google (Gemini / Imagen) otherwise. */
export function imageProviderOf(settings: PlatformSettings): "openai" | "gemini" {
  return /^(gpt-image|dall-e)/i.test(settings.ai.image_model || "gpt-image-2") ? "openai" : "gemini";
}

const GEMINI_API = "https://generativelanguage.googleapis.com/v1beta";
const geminiKey = () => ({ "x-goog-api-key": process.env.GEMINI_API_KEY ?? "" });

/** Google's own reasons for stopping a picture on safety grounds (finishReason / blockReason). */
const GEMINI_BLOCKED = /SAFETY|PROHIBITED|BLOCKLIST|SPII|RECITATION/i;

/** Google's image model that can start from a picture (Imagen can't). */
const GEMINI_IMAGE_MODEL = "gemini-3.1-flash-image";

async function generateGeminiImage(model0: string, prompt: string, ref?: RefImage): Promise<ImageResult> {
  // Imagen only draws from words, so a picture to start from goes to Gemini's image model.
  const model = ref && /^imagen/i.test(model0) ? GEMINI_IMAGE_MODEL : model0;
  // Imagen models use :predict; Gemini image models answer through generateContent.
  if (/^imagen/i.test(model)) {
    const json = await postJson(`${GEMINI_API}/models/${encodeURIComponent(model)}:predict`, geminiKey(), {
      instances: [{ prompt }],
      parameters: { sampleCount: 1 },
    });
    const p = (json.predictions as { bytesBase64Encoded?: string; mimeType?: string; raiFilteredReason?: string }[] | undefined)?.[0];
    if (p?.bytesBase64Encoded) return { src: `data:${p.mimeType ?? "image/png"};base64,${p.bytesBase64Encoded}`, model };
    // Imagen leaves the picture out only when its safety filter removed it.
    throw new Error(`The image was blocked by the provider's safety filter${p?.raiFilteredReason ? `: ${p.raiFilteredReason}` : "."}`);
  }
  // Gemini image models sometimes answer with words only (a question, or "Sure, here it is")
  // and no picture. That isn't a block, so ask once more, plainly, before giving up.
  for (const ask of [prompt, `Create this image now. Reply with the image only, without questions or text.\n\n${prompt}`]) {
    const json = await postJson(`${GEMINI_API}/models/${encodeURIComponent(model)}:generateContent`, geminiKey(), {
      contents: [{ role: "user", parts: geminiParts(ask, ref) }],
      generationConfig: { responseModalities: ["TEXT", "IMAGE"] },
    });
    const blockReason = (json.promptFeedback as { blockReason?: string } | undefined)?.blockReason;
    if (blockReason) throw new Error(`The request was blocked by the provider's safety filter: ${blockReason}`);
    const candidate = (json.candidates as { finishReason?: string; content?: { parts?: unknown[] } }[] | undefined)?.[0];
    const parts = (candidate?.content?.parts ?? []) as { inlineData?: { mimeType?: string; data?: string } }[];
    const img = parts.find((p) => p.inlineData?.data)?.inlineData;
    if (img?.data) return { src: `data:${img.mimeType ?? "image/png"};base64,${img.data}`, model };
    if (candidate?.finishReason && GEMINI_BLOCKED.test(candidate.finishReason)) {
      throw new Error(`The image was blocked by the provider's safety filter: ${candidate.finishReason}`);
    }
  }
  throw new Error("The AI answered without a picture. Try describing the picture you want in a few clear words.");
}

export async function generateImage(settings: PlatformSettings, prompt: string, ref?: RefImage): Promise<ImageResult> {
  if (imageProviderOf(settings) === "gemini") return generateGeminiImage(settings.ai.image_model, prompt, ref);
  const model = settings.ai.image_model || "gpt-image-2";
  if (ref) return editOpenaiImage(model, prompt, ref);
  const json = await postJson(
    "https://api.openai.com/v1/images/generations",
    { authorization: `Bearer ${process.env.OPENAI_API_KEY ?? ""}` },
    { model, prompt, size: "1024x1024", n: 1 },
  );
  const first = (json.data as { b64_json?: string; url?: string }[] | undefined)?.[0];
  if (first?.b64_json) return { src: `data:image/png;base64,${first.b64_json}`, model };
  if (first?.url) return { src: first.url, model };
  throw new Error("The image provider returned no image.");
}

/** OpenAI: a new picture made from the user's own (the edits endpoint takes the file itself). */
async function editOpenaiImage(model: string, prompt: string, ref: RefImage): Promise<ImageResult> {
  const form = new FormData();
  form.set("model", model);
  form.set("prompt", prompt);
  form.set("size", "1024x1024");
  form.set("image", new Blob([Buffer.from(ref.data, "base64")], { type: ref.mime }), `picture.${ref.mime.split("/")[1]}`);
  const res = await fetch("https://api.openai.com/v1/images/edits", {
    method: "POST",
    headers: { authorization: `Bearer ${process.env.OPENAI_API_KEY ?? ""}` },
    body: form,
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  const json = (await res.json().catch(() => ({}))) as { data?: { b64_json?: string; url?: string }[]; error?: { message?: string } };
  if (!res.ok) throw new Error(json.error?.message || `AI provider returned ${res.status}`);
  const first = json.data?.[0];
  if (first?.b64_json) return { src: `data:image/png;base64,${first.b64_json}`, model };
  if (first?.url) return { src: first.url, model };
  throw new Error("The image provider returned no image.");
}

// ---- Video: Google Gemini Omni Flash, or Kling AI (kling-3.0, the proposal's choice) ----
// Renders take a minute or more, so it's a job: start it, then poll until the
// video is ready, download it and keep our own copy (Kling keeps files 30 days).

const OMNI_MODEL = "gemini-omni-1.2-flash";

/**
 * Which video API and model to call: the one picked in Admin → AI Usage → settings, or,
 * when Kling is picked but its key isn't set, Google's if the Gemini key is there. Google
 * shut its Veo models down in October 2026, so a saved veo-… runs on their replacement.
 */
function videoRoute(settings: PlatformSettings): { provider: "kling" | "google"; model: string } {
  const picked = (settings.ai.video_model || "").trim();
  if (/^kling/i.test(picked) && (process.env.KLING_API_KEY || !process.env.GEMINI_API_KEY)) return { provider: "kling", model: picked };
  return { provider: "google", model: /^gemini-omni-/i.test(picked) ? picked : OMNI_MODEL };
}
export const videoProviderOf = (settings: PlatformSettings) => videoRoute(settings).provider;
export const videoModelOf = (settings: PlatformSettings) => videoRoute(settings).model;

// https://kling.ai/document-api — API key auth ("Authorization: Bearer …"), global endpoint.
const KLING_API = "https://api-singapore.klingai.com";
const klingKey = () => ({ authorization: `Bearer ${process.env.KLING_API_KEY ?? ""}` });
const KLING_JOB = /^kling:([\w-]{1,64})$/;

async function klingJson(res: Response): Promise<Record<string, unknown>> {
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok || (typeof json.code === "number" && json.code !== 0)) {
    const message = typeof json.message === "string" && json.message ? json.message : `Kling returned ${res.status}`;
    throw new Error(message);
  }
  return json;
}

async function startKlingVideo(model: string, prompt: string): Promise<VideoJob> {
  // Kling 3.0 Standard: 720p, vertical for reels / shorts, 5 seconds, no audio.
  const res = await fetch(`${KLING_API}/text-to-video/${encodeURIComponent(model.toLowerCase())}`, {
    method: "POST",
    headers: { "content-type": "application/json", ...klingKey() },
    body: JSON.stringify({
      prompt: prompt.slice(0, 2500),
      settings: { resolution: "720p", aspect_ratio: "9:16", duration: 5, audio: "off", multi_shot: false },
      options: { watermark_info: { enabled: false } },
    }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  const json = await klingJson(res);
  const id = (json.data as { id?: string | number } | undefined)?.id;
  if (id === undefined || id === null || id === "") throw new Error("The video provider didn't start the job.");
  return { operation: `kling:${id}`, model };
}

async function checkKlingVideo(id: string): Promise<VideoStatus> {
  const res = await fetch(`${KLING_API}/tasks?task_ids=${encodeURIComponent(id)}`, { headers: klingKey(), signal: AbortSignal.timeout(TIMEOUT_MS) });
  // An error answer here (Kling busy, a 5xx) throws: the caller keeps waiting and checks
  // again, and only gives up after 20 minutes. A video fails only when Kling says so.
  const json = await klingJson(res);
  const task = (json.data as { status?: string; message?: string; outputs?: { type?: string; url?: string }[] }[] | undefined)?.[0];
  if (!task || task.status === "submitted" || task.status === "processing") return { state: "running" };
  if (task.status === "failed") return { state: "failed", error: task.message || "The video couldn't be generated — try describing it differently." };
  const uri = task.outputs?.find((o) => o.type === "video" && o.url)?.url;
  return uri ? { state: "done", uri } : { state: "failed", error: task.message || "The video provider returned no video." };
}

// https://aistudio.google.com/docs/omni — the Interactions API, run in the background.
// Billed by the second (about $0.07 at 720p), so the length is always set.
const OMNI_JOB = /^omni:([\w.-]{1,400})$/;
const OMNI_SECONDS = { min: 3, max: 15, usual: 8 };
const omniHeaders = () => ({ ...geminiKey(), "Api-Revision": "2026-05-20" });

/** The length and shape asked for in the brief ("Aspect ratio 16:9, about 8 seconds", "10 second video"). */
export function videoFormat(prompt: string): { seconds: number; ratio: "9:16" | "16:9" } {
  const asked =
    [...prompt.matchAll(/\babout (\d{1,2}) ?s(?:ec(?:ond)?s?)?\b/gi)].pop()?.[1] ??
    /\b(\d{1,2})[\s-]*sec(?:ond)?s?\s+(?:\p{L}+\s+){0,2}?(?:videos?|reels?|clips?|ads?|showcase)\b/iu.exec(prompt)?.[1];
  const seconds = asked ? Math.min(OMNI_SECONDS.max, Math.max(OMNI_SECONDS.min, Number(asked))) : OMNI_SECONDS.usual;
  const ratio = [...prompt.matchAll(/\b(9:16|16:9)\b/g)].pop()?.[1];
  return { seconds, ratio: ratio === "16:9" ? "16:9" : "9:16" };
}

async function startOmniVideo(model: string, prompt: string, ref?: RefImage): Promise<VideoJob> {
  const { seconds, ratio } = videoFormat(prompt);
  // With a picture, the video starts from it: the image first, then what should happen.
  const input = ref
    ? [
        { type: "image", data: ref.data, mime_type: ref.mime },
        { type: "text", text: prompt },
      ]
    : prompt;
  const body = { model, input, response_format: { type: "video", aspect_ratio: ratio, resolution: "720p", duration: `${seconds}s` } };
  const json = await postJson(`${GEMINI_API}/interactions`, omniHeaders(), { ...body, background: true });
  const id = typeof json.id === "string" ? json.id : "";
  if (!OMNI_JOB.test(`omni:${id}`)) throw new Error("The video provider didn't start the job.");
  return { operation: `omni:${id}`, model };
}

async function checkOmniVideo(id: string): Promise<VideoStatus> {
  const res = await fetch(`${GEMINI_API}/interactions/${encodeURIComponent(id)}`, { headers: omniHeaders(), signal: AbortSignal.timeout(TIMEOUT_MS) });
  type ApiError = { message?: string; code?: string | number };
  const json = (await res.json().catch(() => null)) as {
    status?: string;
    error?: ApiError;
    errors?: ApiError[];
    steps?: { type?: string; content?: { type?: string; data?: string; uri?: string }[] }[];
  } | null;
  const error = json?.errors?.[0] ?? json?.error;
  const why = error?.message || (error?.code ? String(error.code) : "");
  // Busy, a server error or a cut-off answer while checking: try again later rather than failing the video.
  if (!json || res.status === 429 || res.status >= 500) throw new Error(why || `Video provider returned ${res.status}`);
  if (!res.ok) return { state: "failed", error: why || `Video provider returned ${res.status}` };
  if (json.status === "in_progress" || json.status === "queued") return { state: "running" };
  const video = (json.steps ?? [])
    .filter((s) => s.type === "model_output")
    .flatMap((s) => s.content ?? [])
    .findLast((c) => c.type === "video" && (c.data || c.uri));
  if (video?.data) return { state: "done", bytes: Buffer.from(video.data, "base64") };
  if (video?.uri) return { state: "done", uri: video.uri };
  return { state: "failed", error: why || "The AI finished without a video. Try describing the video you want in a few clear words." };
}

export interface VideoJob {
  /** "omni:<interaction id>" (Google) or "kling:<task id>". */
  operation: string;
  model: string;
}

export async function startVideo(settings: PlatformSettings, prompt: string, ref?: RefImage): Promise<VideoJob> {
  const { provider, model } = videoRoute(settings);
  if (provider === "google") return startOmniVideo(model, prompt, ref);
  if (!ref) return startKlingVideo(model, prompt);
  // A video from a picture is made by Google's video model, even when Kling is picked.
  if (!process.env.GEMINI_API_KEY) throw new Error("Videos from a picture need Google's video model. BrandGills needs to connect it.");
  return startOmniVideo(OMNI_MODEL, prompt, ref);
}

/** Which company a video job runs at, from its id ("omni:…" or "kling:…"). */
export const videoJobProvider = (operation: string) => (operation.startsWith("kling:") ? "kling" : "gemini");

/** A finished video comes as a link to download or as the file itself. */
export type VideoStatus = { state: "running" } | { state: "done"; uri: string } | { state: "done"; bytes: Buffer } | { state: "failed"; error: string };

export async function checkVideo(operation: string): Promise<VideoStatus> {
  const kling = KLING_JOB.exec(operation);
  if (kling) return checkKlingVideo(kling[1]);
  const omni = OMNI_JOB.exec(operation);
  if (omni) return checkOmniVideo(omni[1]);
  return { state: "failed", error: "Unknown video job." };
}

/** Downloads a finished video: Google files need the Google key; Kling hands back a plain HTTPS link. */
export async function downloadVideo(uri: string): Promise<ArrayBuffer> {
  const google = uri.startsWith("https://generativelanguage.googleapis.com/");
  if (!google && !/^https:\/\/[\w.-]+\//.test(uri)) throw new Error("Unexpected video location.");
  const res = await fetch(uri, { headers: google ? geminiKey() : {}, redirect: "follow", signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!res.ok) throw new Error(`Couldn't download the video (${res.status}).`);
  return res.arrayBuffer();
}
