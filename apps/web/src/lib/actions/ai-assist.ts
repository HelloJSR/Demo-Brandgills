"use server";

import { getCurrentProfile } from "@/lib/auth/require-role";
import { createAdminClient } from "@/lib/supabase/admin";
import { getPlatformSettings } from "@/lib/platform-settings";
import { aiAvailability, generateText } from "@/lib/ai";
import { isStudioDemo } from "@/lib/demo/guard";
import { personaIdentity } from "@/lib/ai-persona";

// Inline "Help me write" for any free-text field (AiTextarea). Free for the
// user and kept out of the AI Content Studio allowance (getAiAllowance skips
// writing_assist rows) — a per-day cap stops it being used as a free studio.

const ASSIST_TOOL_PREFIX = "writing_assist";
const DAILY_LIMIT = 50;

export type AiAssistMode = "write" | "improve" | "shorten" | "expand" | "professional" | "friendly" | "grammar";

const MODE_INSTRUCTIONS: Record<AiAssistMode, string> = {
  write: "Write the text for this field.",
  improve: "Improve the current text: clearer, more engaging and persuasive. Keep its meaning and facts.",
  shorten: "Make the current text noticeably shorter and tighter. Keep the key points.",
  expand: "Expand the current text with more useful, relevant detail. Don't invent specific facts, numbers or names.",
  professional: "Rewrite the current text in a polished, professional tone.",
  friendly: "Rewrite the current text in a warm, friendly tone.",
  grammar: "Fix only spelling, grammar and punctuation in the current text. Change nothing else.",
};

export interface AiAssistInput {
  mode: AiAssistMode;
  /** What the user typed into the AI bar (optional for the quick actions). */
  instruction?: string;
  /** The field's label / heading, e.g. "Pitch / Message to the Brand". */
  field?: string;
  /** The field's placeholder — usually a good hint of what belongs there. */
  hint?: string;
  /** The field's current text. */
  current?: string;
  /** Page title + other filled-in fields of the same form. */
  context?: string;
  maxLength?: number;
}

export type AiAssistResult = { text: string } | { error: string };

const clip = (v: unknown, n: number) => String(v ?? "").trim().slice(0, n);

export async function aiAssist(input: AiAssistInput): Promise<AiAssistResult> {
  // The local AI Studio demo (/zz-ai-studio, dev only) writes its own text: no AI provider.
  if (await isStudioDemo()) return (await import("@/lib/demo/studio-ai")).demoAiAssist(input);
  const profile = await getCurrentProfile();
  const settings = await getPlatformSettings();
  const avail = aiAvailability(settings, "text", profile.account_type === "admin");
  if (!avail.ok) return { error: avail.reason ?? "AI isn't available right now." };

  const mode: AiAssistMode = input.mode in MODE_INSTRUCTIONS ? input.mode : "write";
  const instruction = clip(input.instruction, 500);
  const current = clip(input.current, 6000);
  if (mode !== "write" && !current) return { error: "Write something first, then ask AI to rework it." };
  if (mode === "write" && !instruction && !current && !input.field && !input.hint) return { error: "Tell the AI what to write." };

  const admin = createAdminClient();
  const since = new Date(Date.now() - 24 * 60 * 60_000).toISOString();
  const { count } = await admin
    .from("ai_usage_logs")
    .select("id", { count: "exact", head: true })
    .eq("profile_id", profile.id)
    .like("tool", `${ASSIST_TOOL_PREFIX}.%`)
    .gte("created_at", since);
  if ((count ?? 0) >= DAILY_LIMIT) return { error: `You've used AI writing help ${DAILY_LIMIT} times today. Please try again tomorrow.` };

  const maxLength = Number(input.maxLength) > 0 ? Math.min(Number(input.maxLength), 10_000) : null;
  const system = [
    personaIdentity(profile),
    "Here you are filling in a form field inside BrandGills, the influencer-marketing platform where brands run campaigns and creators collaborate with them.",
    `The user is a ${profile.account_type} filling in a text field in the app. Write the text that goes into that field.`,
    "Reply with the field's text only — no preamble, no quotes around it, no markdown headings or bold. Plain line breaks and simple '-' bullets are fine where the field suits a list.",
    "Write in the same language and script the user writes in (English, Hindi or Hinglish); default to English.",
    "Never invent specific facts about the user — names, numbers, prices, follower counts, dates or past work. Where such a detail is needed and unknown, use a short [placeholder] in square brackets.",
    maxLength ? `The field allows at most ${maxLength} characters — stay well under it.` : "Keep it a sensible length for a form field.",
  ].join("\n");

  const prompt = [
    input.field ? `Field: ${clip(input.field, 200)}` : "",
    input.hint ? `Field hint: ${clip(input.hint, 300)}` : "",
    input.context ? `Context from the page:\n${clip(input.context, 2000)}` : "",
    current ? `Current text:\n"""\n${current}\n"""` : "The field is empty.",
    `Task: ${MODE_INSTRUCTIONS[mode]}`,
    instruction ? `User's request: ${instruction}` : "",
  ]
    .filter(Boolean)
    .join("\n\n");

  const tool = `${ASSIST_TOOL_PREFIX}.${profile.account_type}`;
  try {
    const res = await generateText(settings, system, prompt);
    let text = res.text.replace(/^```\w*\n?|\n?```$/g, "").trim();
    if (!text) throw new Error("The AI returned an empty answer — try rephrasing.");
    if (maxLength && text.length > maxLength) text = text.slice(0, maxLength).trimEnd();
    await admin.from("ai_usage_logs").insert({ profile_id: profile.id, tool, provider: settings.ai.provider, model: res.model, credits_used: 0, tokens_used: res.tokens, status: "success" });
    return { text };
  } catch (e) {
    const raw = e instanceof Error ? e.message : "";
    await admin.from("ai_usage_logs").insert({ profile_id: profile.id, tool, provider: settings.ai.provider, model: null, credits_used: 0, status: "failed" });
    if (/quota|billing|rate.?limit|exceeded|resource.?exhausted|429/i.test(raw)) return { error: "AI has reached its usage limit for now. Please try again later." };
    if (/high demand|overloaded|unavailable|try again later|503/i.test(raw)) return { error: "The AI is busy right now. Please try again in a minute." };
    if (/safety|blocked|policy|filtered/i.test(raw)) return { error: "That request was blocked by the AI's safety filters — try rephrasing." };
    return { error: "Couldn't generate this time. Please try again." };
  }
}
