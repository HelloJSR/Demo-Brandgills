import "server-only";
import { createClient } from "@/lib/supabase/server";
import { getWaAccount, getWaTemplates, waMissingMigration } from "@/lib/whatsapp/data";
import { whatsappTemplatesConnected } from "@/lib/whatsapp/provider";
import type { StudioMessage, StudioMessagesMissing } from "@/lib/content-studio/message-types";

// Read side of AI Content Studio → Messaging, through the signed-in session (RLS:
// the brand and its workspace team).

export interface StudioMessages {
  messages: StudioMessage[];
  /** Opted-in WhatsApp contacts who can receive messages. */
  contacts: number;
  missing: StudioMessagesMissing;
  /** WhatsApp reviews templates for real (otherwise test mode approves them at once). */
  live: boolean;
  /** The business name shown in the template preview. */
  businessName: string;
}

export async function getStudioMessages(brandId: string, brandName: string): Promise<StudioMessages> {
  const suiteMissing = await waMissingMigration();
  if (suiteMissing) return { messages: [], contacts: 0, missing: suiteMissing, live: whatsappTemplatesConnected(), businessName: brandName };
  const supabase = await createClient();
  const [templates, tagRows, contacts, account] = await Promise.all([
    getWaTemplates(brandId),
    // A real read, so a missing column shows up as an error.
    supabase.from("wa_templates").select("id, tags").eq("brand_id", brandId),
    supabase.from("wa_contacts").select("id", { count: "exact", head: true }).eq("brand_id", brandId).eq("opted_in", true),
    getWaAccount(brandId),
  ]);
  const tagsOf = new Map(((tagRows.data ?? []) as { id: string; tags: string[] | null }[]).map((r) => [r.id, r.tags ?? []]));
  return {
    messages: templates.map((t) => ({ ...t, tags: tagsOf.get(t.id) ?? [] })),
    contacts: contacts.count ?? 0,
    missing: tagRows.error ? "0103" : null,
    live: whatsappTemplatesConnected(),
    businessName: account?.display_name || brandName,
  };
}
