import type { AiToolKind, PlatformSettings } from "@brandgills/shared";

// AI provider calls for the AI Content Studio (server only). The provider and
// models come from Admin → AI Usage → settings; API keys are environment
// variables and never leave the server. Plain REST calls — no SDKs — so any
// of the three providers can be switched on by adding its key.

const TIMEOUT_MS = 90_000;

const TEXT_KEYS = {
  openai: "OPENAI_API_KEY",
  gemini: "GEMINI_API_KEY",
  anthropic: "ANTHROPIC_API_KEY",
} as const;

export interface AiAvailability {
  ok: boolean;
  /** Why not, in words a user can read. */
  reason?: string;
}

/** Can this kind of tool run right now in this deployment? */
export function aiAvailability(settings: PlatformSettings, kind: AiToolKind): AiAvailability {
  if (!settings.ai.enabled) return { ok: false, reason: "AI tools are switched off by BrandGills." };
  if (kind === "text") {
    const envKey = TEXT_KEYS[settings.ai.provider as keyof typeof TEXT_KEYS];
    return envKey && process.env[envKey] ? { ok: true } : { ok: false, reason: "The AI text provider isn't connected yet." };
  }
  if (kind === "image") {
    return process.env.OPENAI_API_KEY ? { ok: true } : { ok: false, reason: "AI images need an OpenAI key, which isn't connected yet." };
  }
  return { ok: false, reason: "AI video needs a video provider (Kling / Runway), which isn't connected yet." };
}

async function postJson(url: string, headers: Record<string, string>, body: unknown): Promise<Record<string, unknown>> {
  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(TIMEOUT_MS),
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

export async function generateText(settings: PlatformSettings, system: string, prompt: string): Promise<TextResult> {
  const model = settings.ai.text_model;
  const provider = settings.ai.provider;

  if (provider === "anthropic") {
    const json = await postJson(
      "https://api.anthropic.com/v1/messages",
      { "x-api-key": process.env.ANTHROPIC_API_KEY ?? "", "anthropic-version": "2023-06-01" },
      { model, max_tokens: 2048, system, messages: [{ role: "user", content: prompt }] },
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

  if (provider === "gemini") {
    const json = await postJson(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
      { "x-goog-api-key": process.env.GEMINI_API_KEY ?? "" },
      { systemInstruction: { parts: [{ text: system }] }, contents: [{ role: "user", parts: [{ text: prompt }] }] },
    );
    const parts = ((json.candidates as { content?: { parts?: { text?: string }[] } }[] | undefined)?.[0]?.content?.parts ?? []) as { text?: string }[];
    const usage = json.usageMetadata as { totalTokenCount?: number } | undefined;
    return { text: parts.map((p) => p.text ?? "").join("").trim(), tokens: usage?.totalTokenCount ?? null, model };
  }

  // OpenAI (default)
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

export async function generateImage(settings: PlatformSettings, prompt: string): Promise<ImageResult> {
  const model = settings.ai.image_model || "gpt-image-1";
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
