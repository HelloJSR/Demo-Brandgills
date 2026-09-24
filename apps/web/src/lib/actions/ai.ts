"use server";

import { randomUUID } from "crypto";
import { revalidatePath } from "next/cache";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { createAdminClient } from "@/lib/supabase/admin";
import { getPlatformSettings } from "@/lib/platform-settings";
import { pageAccess } from "@/lib/features";
import { aiAvailability, generateImage, generateText } from "@/lib/ai";
import { freeLeft, getAiAllowance, portalOf } from "@/lib/ai-studio";
import { AI_LENGTHS, AI_PLATFORMS, AI_TONES, AI_TOOLS, aiToolFeatureKey, featureCost } from "@brandgills/shared";

export type AiGenerateState =
  | {
      error?: string;
      text?: string;
      image?: string;
      charged?: number;
      /** Free generations left this month after this one (null = unlimited). */
      freeLeft?: number | null;
      at?: number;
    }
  | undefined;

const pick = <T extends readonly string[]>(list: T, v: FormDataEntryValue | null): T[number] | null =>
  (list as readonly string[]).includes(String(v)) ? (String(v) as T[number]) : null;

// One AI Content Studio generation. Order matters: every check that can fail
// for free runs first; credits are only taken right before the provider call
// and are refunded if the provider fails.
export async function generateAi(toolId: string, _prev: AiGenerateState, formData: FormData): Promise<AiGenerateState> {
  const profile = await getCurrentProfile();
  const portal = portalOf(profile);
  const tool = AI_TOOLS.find((t) => t.id === toolId && t.portals.includes(portal));
  if (!tool) return { error: "Unknown AI tool." };

  const settings = await getPlatformSettings();
  const studio = await pageAccess(profile.id, `${portal}.ai_studio`);
  if (studio.state !== "open") return { error: "Unlock the AI Content Studio first." };

  const featureKey = aiToolFeatureKey(portal, tool.id);
  const feature = settings.features[featureKey];
  if (feature?.mode === "off") return { error: `${tool.title} is turned off by BrandGills.` };
  const avail = aiAvailability(settings, tool.kind);
  if (!avail.ok) return { error: avail.reason };

  const prompt = String(formData.get("prompt") ?? "").trim();
  if (prompt.length < 3) return { error: "Describe what you want in a few words." };
  if (prompt.length > 2000) return { error: "Keep the description under 2,000 characters." };

  const platform = pick(AI_PLATFORMS, formData.get("platform"));
  const tone = pick(AI_TONES, formData.get("tone"));
  const length = pick(AI_LENGTHS, formData.get("length"));

  // Free monthly allowance first, then the tool's price.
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

  const log = (row: Record<string, unknown>) =>
    admin
      .from("ai_usage_logs")
      .insert({ profile_id: profile.id, tool: `${portal}.${tool.id}`, provider: tool.kind === "image" ? "openai" : settings.ai.provider, prompt, ...row })
      .then(({ error }) => {
        // Before migration 0038 the prompt/output/error columns don't exist —
        // still record the usage itself.
        if (error) return admin.from("ai_usage_logs").insert({ profile_id: profile.id, tool: `${portal}.${tool.id}`, provider: settings.ai.provider, model: row.model, credits_used: row.credits_used, tokens_used: row.tokens_used, status: row.status });
      });

  try {
    if (tool.kind === "image") {
      const brief = tool.instruction ? `${tool.instruction} ${prompt}` : prompt;
      const img = await generateImage(settings, brief);
      await log({ model: img.model, credits_used: cost, status: "success", output: "[image]" });
      revalidatePath(`/${portal}/ai-studio`);
      return { image: img.src, charged: cost, freeLeft: left === null ? null : Math.max(0, left - 1), at: Date.now() };
    }

    const system = [
      "You are BrandGills' AI marketing assistant for influencers and brands.",
      tool.instruction,
      platform ? `Platform: ${platform}.` : "",
      tone ? `Tone: ${tone}.` : "",
      length ? `Length: ${length}.` : "",
      "Reply with the content only — no preamble.",
    ]
      .filter(Boolean)
      .join("\n");
    const res = await generateText(settings, system, prompt);
    if (!res.text) throw new Error("The AI returned an empty answer — try rephrasing.");
    await log({ model: res.model, credits_used: cost, tokens_used: res.tokens, status: "success", output: res.text });
    revalidatePath(`/${portal}/ai-studio`);
    return { text: res.text, charged: cost, freeLeft: left === null ? null : Math.max(0, left - 1), at: Date.now() };
  } catch (e) {
    const message = e instanceof Error ? e.message : "The AI provider failed.";
    if (cost > 0) {
      // Refund — the user shouldn't pay for a generation that didn't happen.
      await admin.from("credit_transactions").insert({
        profile_id: profile.id,
        type: "ai_refund",
        description: `Refund: ${tool.title} generation failed`,
        amount: cost,
        direction: "credit",
      });
    }
    await log({ model: null, credits_used: 0, status: "failed", error: message.slice(0, 500) });
    return { error: `Couldn't generate: ${message}${cost > 0 ? " Your credits were refunded." : ""}` };
  }
}
