"use server";

import { getCurrentProfile } from "@/lib/auth/require-role";
import { createAdminClient } from "@/lib/supabase/admin";
import { getPlatformSettings } from "@/lib/platform-settings";
import { aiAvailability, generateText } from "@/lib/ai";
import { isStudioDemo } from "@/lib/demo/guard";
import { personaSystem } from "@/lib/ai-persona";

// AI home's plain chat: "hii", "what can you do?", "make it shorter" — a short
// conversational answer, like a chat assistant. Free, logged under the
// writing_assist prefix, so it shares that daily cap and stays out of the
// AI Content Studio allowance (getAiAllowance skips writing_assist rows).

const DAILY_LIMIT = 50;
const clip = (v: unknown, n: number) => String(v ?? "").trim().slice(0, n);

export interface AiChatTurn {
  q: string;
  a: string;
}
export type AiChatResult = { text: string } | { error: string };

export async function chatAi(input: { message: string; history?: AiChatTurn[] }): Promise<AiChatResult> {
  const message = clip(input.message, 2000);
  if (!message) return { error: "Type a message first." };
  const history = (Array.isArray(input.history) ? input.history : []).slice(-6).map((t) => ({ q: clip(t?.q, 1000), a: clip(t?.a, 2500) }));
  if (await isStudioDemo()) return (await import("@/lib/demo/studio-ai")).demoChatAi(message);

  const profile = await getCurrentProfile();
  const settings = await getPlatformSettings();
  const avail = aiAvailability(settings, "text", profile.account_type === "admin");
  if (!avail.ok) return { error: avail.reason ?? "AI isn't available right now." };

  const admin = createAdminClient();
  const since = new Date(Date.now() - 24 * 60 * 60_000).toISOString();
  const { count } = await admin
    .from("ai_usage_logs")
    .select("id", { count: "exact", head: true })
    .eq("profile_id", profile.id)
    .like("tool", "writing_assist.%")
    .gte("created_at", since);
  if ((count ?? 0) >= DAILY_LIMIT) return { error: `You've chatted with AI ${DAILY_LIMIT} times today. Please try again tomorrow.` };

  const system = [
    personaSystem(profile, "chat"),
    "Chat naturally, like an expert colleague. Keep replies short: one to four short lines unless the user asks for more or the task needs it (a caption, a script, a plan).",
    "For a greeting, greet back warmly by name if you know it and ask what they'd like to work on today.",
    "If the user asks to change something from earlier in the conversation, do it and reply with the changed content only.",
    "Plain text only: no markdown headings or bold.",
  ].join("\n");
  const prompt = [
    ...history.flatMap((t) => [`User: ${t.q}`, `Assistant: ${t.a}`]),
    `User: ${message}`,
    "Assistant:",
  ].join("\n\n");

  const tool = "writing_assist.chat";
  try {
    const res = await generateText(settings, system, prompt);
    const text = res.text.replace(/^Assistant:\s*/i, "").trim();
    if (!text) throw new Error("The AI returned an empty answer — try rephrasing.");
    await admin.from("ai_usage_logs").insert({ profile_id: profile.id, tool, provider: settings.ai.provider, model: res.model, credits_used: 0, tokens_used: res.tokens, status: "success" });
    return { text };
  } catch (e) {
    const raw = e instanceof Error ? e.message : "";
    await admin.from("ai_usage_logs").insert({ profile_id: profile.id, tool, provider: settings.ai.provider, model: null, credits_used: 0, status: "failed" });
    if (/quota|billing|rate.?limit|exceeded|resource.?exhausted|429/i.test(raw)) return { error: "AI has reached its usage limit for now. Please try again later." };
    if (/high demand|overloaded|unavailable|try again later|503/i.test(raw)) return { error: "The AI is busy right now. Please try again in a minute." };
    if (/safety|blocked|policy|filtered/i.test(raw)) return { error: "That message was blocked by the AI's safety filters — try rephrasing." };
    return { error: "Couldn't reply this time. Please try again." };
  }
}
