"use server";

import { getCurrentProfile } from "@/lib/auth/require-role";
import { createAdminClient } from "@/lib/supabase/admin";
import { getPlatformSettings } from "@/lib/platform-settings";
import { aiAvailability, generateText } from "@/lib/ai";
import { isStudioDemo } from "@/lib/demo/guard";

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

  const name = profile.business_name || profile.full_name || "";
  const system = [
    "You are BrandGills AI, a friendly marketing assistant inside BrandGills, an influencer-marketing platform for brands and creators.",
    name ? `You're talking with ${name} (${profile.account_type}).` : `You're talking with a ${profile.account_type}.`,
    "Chat naturally, like a helpful assistant. Keep replies short: one to four short lines unless the user asks for more.",
    "Reply in the same language and script the user writes in. If they write Hindi in Devanagari, reply in Devanagari; Hinglish in Latin letters, reply in Hinglish; otherwise English.",
    "For a greeting, greet back warmly and ask what they'd like to create today. You can help with captions, hashtags, social posts, reel scripts, ad copy, emails, blogs, images, posters, videos and campaign plans.",
    "If the user asks to change something from earlier in the conversation, do it and reply with the changed content only.",
    "Plain text only: no markdown headings or bold. Never invent facts about the user's business (prices, dates, names).",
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
