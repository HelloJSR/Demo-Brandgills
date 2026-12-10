import { createAdminClient } from "@/lib/supabase/admin";
import { getPlatformSettings } from "@/lib/platform-settings";
import { aiAvailability, generateText } from "@/lib/ai";
import { deliverText } from "@/lib/whatsapp/dispatch";
import { logFreeAiUse } from "@/lib/ai-log";

// "AI active" on a chat: when a customer writes, BrandGills' AI answers on the
// brand's behalf. It is switched on per chat from the inbox, replies only
// inside the 24-hour window (the customer just wrote), keeps answers short and
// hands over to the team when it is not sure. Never throws: a failure here
// must not break the webhook.

type Db = ReturnType<typeof createAdminClient>;

const MAX_REPLIES_PER_HOUR = 30;
const AI_TOOL = "whatsapp_ai.brand";
const chatKey = (conversationId: string) => `wa:${conversationId}`;

export async function maybeAiReply(
  db: Db,
  input: { brandId: string; conversationId: string; contact: { id: string; name: string | null; phone: string }; phoneNumberId: string | null; brandName: string; about: string | null },
): Promise<boolean> {
  try {
    // The column comes with migration 0067; without it the chat simply has no AI.
    const { data: flag, error } = await db.from("wa_conversations").select("ai_enabled").eq("id", input.conversationId).maybeSingle();
    if (error || !flag?.ai_enabled) return false;

    const settings = await getPlatformSettings();
    if (!aiAvailability(settings, "text").ok) return false;

    // A cap per hour on the AI's own replies in this chat, so a chatty customer (or a loop)
    // can't run up the AI bill; the team's messages don't count. Before migration 0038
    // (no prompt column) it falls back to all messages sent in the chat.
    const since = new Date(Date.now() - 3_600_000).toISOString();
    const ai = await db
      .from("ai_usage_logs")
      .select("id", { count: "exact", head: true })
      .eq("profile_id", input.brandId)
      .eq("tool", AI_TOOL)
      .eq("prompt", chatKey(input.conversationId))
      .gte("created_at", since);
    const count = ai.error
      ? (await db.from("wa_messages").select("id", { count: "exact", head: true }).eq("conversation_id", input.conversationId).eq("direction", "out").gte("created_at", since)).count
      : ai.count;
    if ((count ?? 0) >= MAX_REPLIES_PER_HOUR) return false;

    const { data: recent } = await db
      .from("wa_messages")
      .select("direction, body, kind")
      .eq("conversation_id", input.conversationId)
      .eq("hidden", false)
      .in("kind", ["text", "template", "button", "media"])
      .order("created_at", { ascending: false })
      .limit(12);
    const transcript = ((recent ?? []) as { direction: "in" | "out"; body: string }[])
      .reverse()
      .filter((m) => m.body?.trim())
      .map((m) => `${m.direction === "in" ? "Customer" : input.brandName}: ${m.body.trim().slice(0, 600)}`)
      .join("\n");
    if (!transcript) return false;

    const system = [
      `You answer WhatsApp messages for the business "${input.brandName}"${input.about ? ` (${input.about})` : ""}.`,
      "Reply in the same language as the customer's last message, in one to three short sentences, friendly and plain, no markdown.",
      "Only use facts that appear in the conversation. Never invent prices, offers, links, dates or promises.",
      "If you do not know, or the customer asks for a person, say a team member will reply shortly.",
    ].join(" ");
    const result = await generateText(settings, system, `Conversation so far:\n${transcript}\n\nWrite the next reply from ${input.brandName}.`);
    const text = result.text.replace(/^["'\s]+|["'\s]+$/g, "").slice(0, 900);
    // Free for the brand, but logged so Admin → AI Usage shows the cost (and for the cap above).
    await logFreeAiUse(db, { profileId: input.brandId, tool: AI_TOOL, provider: settings.ai.provider, model: result.model, tokens: result.tokens, key: chatKey(input.conversationId), ok: !!text });
    if (!text) return false;

    await deliverText(db, { brandId: input.brandId, conversationId: input.conversationId, contact: input.contact, body: text, phoneNumberId: input.phoneNumberId });
    return true;
  } catch (e) {
    console.error("WhatsApp AI reply failed:", e instanceof Error ? e.message : e);
    return false;
  }
}
