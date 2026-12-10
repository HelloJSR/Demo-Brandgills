import type { createAdminClient } from "@/lib/supabase/admin";

// Records an AI use that is free for the user and outside the AI Content Studio
// (WhatsApp AI replies, Google review replies), so Admin → AI Usage shows its cost.
// These tools are in FREE_AI_TOOL_PREFIXES (lib/ai-studio.ts): they never count
// against the studio allowance. Never throws.

type Db = ReturnType<typeof createAdminClient>;

export async function logFreeAiUse(
  db: Db,
  u: { profileId: string; tool: string; provider: string; model: string | null; tokens: number | null; ok: boolean; key?: string },
): Promise<void> {
  try {
    const base: Record<string, unknown> = { profile_id: u.profileId, tool: u.tool, provider: u.provider, model: u.model, credits_used: 0, tokens_used: u.tokens, status: u.ok ? "success" : "failed" };
    // `prompt` holds a key for per-chat caps (e.g. "wa:<conversation id>"); before migration 0038 it doesn't exist.
    const { error } = await db.from("ai_usage_logs").insert(u.key ? { ...base, prompt: u.key } : base);
    if (error && u.key) await db.from("ai_usage_logs").insert(base);
  } catch {
    // Logging must never break a reply.
  }
}
