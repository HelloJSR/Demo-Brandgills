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
  const video = videoProviderOf(settings);
  if (!video) return { ok: false, reason: "AI video needs a Kling (kling-3.0) or Google Veo model (Admin → AI Usage → settings)." };
  const key = video === "kling" ? "KLING_API_KEY" : "GEMINI_API_KEY";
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

export async function generateText(settings: PlatformSettings, system: string, prompt: string): Promise<TextResult> {
  const route = textRoute(settings);
  if (!route) throw new Error("The AI text provider isn't connected yet.");
  const { provider, model } = route;
  const first =
    provider === "anthropic"
      ? () => anthropicText(model, system, prompt)
      : provider === "gemini"
        ? () => geminiText(model, system, prompt, model === GEMINI_TEXT_FALLBACK ? GEMINI_TEXT_FALLBACK_MS : GEMINI_TEXT_FIRST_TRY_MS)
        : () => openaiText(model, system, prompt);
  try {
    return await first();
  } catch (e) {
    // Google's bigger Flash models regularly answer "high demand", any provider can be
    // overloaded or slow, and older model names get retired — fall back to Google's lite
    // model (when its key is set) instead of failing the user's generation.
    const canFallBack = !!process.env.GEMINI_API_KEY && !(provider === "gemini" && model === GEMINI_TEXT_FALLBACK);
    if (!canFallBack || !(isTimeout(e) || RECOVERABLE.test(e instanceof Error ? e.message : ""))) throw isTimeout(e) ? new Error(BUSY) : e;
    try {
      return await geminiText(GEMINI_TEXT_FALLBACK, system, prompt, GEMINI_TEXT_FALLBACK_MS);
    } catch (e2) {
      throw isTimeout(e2) ? new Error(BUSY) : e2;
    }
  }
}

async function geminiText(m: string, system: string, prompt: string, timeoutMs: number): Promise<TextResult> {
  const json = await postJson(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(m)}:generateContent`,
    { "x-goog-api-key": process.env.GEMINI_API_KEY ?? "" },
    { systemInstruction: { parts: [{ text: system }] }, contents: [{ role: "user", parts: [{ text: prompt }] }] },
    timeoutMs,
  );
  const parts = ((json.candidates as { content?: { parts?: { text?: string }[] } }[] | undefined)?.[0]?.content?.parts ?? []) as { text?: string }[];
  const usage = json.usageMetadata as { totalTokenCount?: number } | undefined;
  return { text: parts.map((p) => p.text ?? "").join("").trim(), tokens: usage?.totalTokenCount ?? null, model: m };
}

async function anthropicText(model: string, system: string, prompt: string): Promise<TextResult> {
  const json = await postJson(
    "https://api.anthropic.com/v1/messages",
    { "x-api-key": process.env.ANTHROPIC_API_KEY ?? "", "anthropic-version": "2023-06-01" },
    // Room for a month's campaign plan (JSON); everyday texts are far shorter.
    { model, max_tokens: 4096, system, messages: [{ role: "user", content: prompt }] },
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

async function openaiText(model: string, system: string, prompt: string): Promise<TextResult> {
  const json = await postJson(
    "https://api.openai.com/v1/chat/completions",
    { authorization: `Bearer ${process.env.OPENAI_API_KEY ?? ""}` },
    {
      model,
      messages: [
        { role: "system", content: system },
        { role: "user", content: prompt },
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

async function generateGeminiImage(model: string, prompt: string): Promise<ImageResult> {
  // Imagen models use :predict; Gemini image models answer through generateContent.
  if (/^imagen/i.test(model)) {
    const json = await postJson(`${GEMINI_API}/models/${encodeURIComponent(model)}:predict`, geminiKey(), {
      instances: [{ prompt }],
      parameters: { sampleCount: 1 },
    });
    const p = (json.predictions as { bytesBase64Encoded?: string; mimeType?: string }[] | undefined)?.[0];
    if (p?.bytesBase64Encoded) return { src: `data:${p.mimeType ?? "image/png"};base64,${p.bytesBase64Encoded}`, model };
    throw new Error("The image was blocked or empty — try describing it differently.");
  }
  const json = await postJson(`${GEMINI_API}/models/${encodeURIComponent(model)}:generateContent`, geminiKey(), {
    contents: [{ role: "user", parts: [{ text: prompt }] }],
    generationConfig: { responseModalities: ["TEXT", "IMAGE"] },
  });
  const parts = ((json.candidates as { content?: { parts?: unknown[] } }[] | undefined)?.[0]?.content?.parts ?? []) as {
    inlineData?: { mimeType?: string; data?: string };
  }[];
  const img = parts.find((p) => p.inlineData?.data)?.inlineData;
  if (img?.data) return { src: `data:${img.mimeType ?? "image/png"};base64,${img.data}`, model };
  throw new Error("The image was blocked or empty — try describing it differently.");
}

export async function generateImage(settings: PlatformSettings, prompt: string): Promise<ImageResult> {
  if (imageProviderOf(settings) === "gemini") return generateGeminiImage(settings.ai.image_model, prompt);
  const model = settings.ai.image_model || "gpt-image-2";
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

// ---- Video: Kling AI (kling-3.0, the proposal's choice) or Google Veo ----
// Renders take a minute or more, so it's a job: start it, then poll until the
// video is ready, download it and keep our own copy (Kling keeps files 30 days).

/** Which video API the video model uses: Kling for kling-…, Google for veo-…. */
export function videoProviderOf(settings: PlatformSettings): "kling" | "veo" | null {
  const m = settings.ai.video_model || "";
  if (/^kling/i.test(m)) return "kling";
  if (/^veo-/i.test(m)) return "veo";
  return null;
}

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

export interface VideoJob {
  /** Google operation name ("models/veo-…/operations/abc") or "kling:<task id>". */
  operation: string;
  model: string;
}

export async function startVideo(settings: PlatformSettings, prompt: string): Promise<VideoJob> {
  const model = settings.ai.video_model;
  if (videoProviderOf(settings) === "kling") return startKlingVideo(model, prompt);
  const url = `${GEMINI_API}/models/${encodeURIComponent(model)}:predictLongRunning`;
  let json: Record<string, unknown>;
  try {
    // Vertical for reels / shorts; not every Veo model accepts 9:16.
    json = await postJson(url, geminiKey(), { instances: [{ prompt }], parameters: { aspectRatio: "9:16" } });
  } catch (e) {
    if (!/aspect/i.test(e instanceof Error ? e.message : "")) throw e;
    json = await postJson(url, geminiKey(), { instances: [{ prompt }] });
  }
  const operation = typeof json.name === "string" ? json.name : "";
  if (!operation) throw new Error("The video provider didn't start the job.");
  return { operation, model };
}

export type VideoStatus = { state: "running" } | { state: "done"; uri: string } | { state: "failed"; error: string };

export async function checkVideo(operation: string): Promise<VideoStatus> {
  const kling = KLING_JOB.exec(operation);
  if (kling) return checkKlingVideo(kling[1]);
  if (!/^models\/[\w.-]+\/operations\/[\w-]+$/.test(operation)) return { state: "failed", error: "Unknown video job." };
  const res = await fetch(`${GEMINI_API}/${operation}`, { headers: geminiKey(), signal: AbortSignal.timeout(TIMEOUT_MS) });
  const json = (await res.json().catch(() => ({}))) as {
    done?: boolean;
    error?: { message?: string };
    response?: { generateVideoResponse?: { generatedSamples?: { video?: { uri?: string } }[]; raiMediaFilteredReasons?: string[] } };
  };
  // Busy or a server error while checking: try again later rather than failing the video.
  if (res.status === 429 || res.status >= 500) throw new Error(json.error?.message || `Video provider returned ${res.status}`);
  if (!res.ok) return { state: "failed", error: json.error?.message || `Video provider returned ${res.status}` };
  if (!json.done) return { state: "running" };
  if (json.error) return { state: "failed", error: json.error.message || "The video couldn't be generated." };
  const out = json.response?.generateVideoResponse;
  const uri = out?.generatedSamples?.[0]?.video?.uri;
  if (uri) return { state: "done", uri };
  return { state: "failed", error: out?.raiMediaFilteredReasons?.[0] || "The video was blocked — try describing it differently." };
}

/** Downloads a finished video: Veo files need the Google key; Kling hands back a plain HTTPS link. */
export async function downloadVideo(uri: string): Promise<ArrayBuffer> {
  const google = uri.startsWith("https://generativelanguage.googleapis.com/");
  if (!google && !/^https:\/\/[\w.-]+\//.test(uri)) throw new Error("Unexpected video location.");
  const res = await fetch(uri, { headers: google ? geminiKey() : {}, redirect: "follow", signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!res.ok) throw new Error(`Couldn't download the video (${res.status}).`);
  return res.arrayBuffer();
}
