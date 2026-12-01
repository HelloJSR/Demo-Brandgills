import "server-only";
import { createClient } from "@/lib/supabase/server";
import { getEmailSettings, senderOf } from "@/lib/email-suite/data";
import type { StudioEmailsMissing, StudioTemplate } from "@/lib/content-studio/email-types";

// Read side of AI Content Studio → Emails, through the signed-in session (RLS:
// the brand and its workspace team).

export interface StudioEmails {
  templates: StudioTemplate[];
  /** Subscribed contacts ("customers") who can receive emails. */
  customers: number;
  missing: StudioEmailsMissing;
  /** The "From" name shown in previews. */
  sender: string;
  /** Emails that went out in the last 30 days. */
  sent30: number;
}

export async function getStudioEmails(brandId: string, brandName: string): Promise<StudioEmails> {
  const supabase = await createClient();
  // A real read, not a HEAD count: a missing table on a HEAD request reads as "no rows", not as an error.
  const since = new Date(Date.now() - 30 * 86_400_000).toISOString();
  const [{ data, error }, tagsProbe, customers, settings, sent] = await Promise.all([
    supabase.from("email_templates").select("*").eq("brand_id", brandId).order("updated_at", { ascending: false }).limit(500),
    supabase.from("email_templates").select("tags").limit(1),
    supabase.from("email_contacts").select("id", { count: "exact", head: true }).eq("brand_id", brandId).eq("subscribed", true),
    getEmailSettings(brandId),
    supabase.from("email_messages").select("id", { count: "exact", head: true }).eq("brand_id", brandId).eq("direction", "out").eq("status", "sent").gte("created_at", since),
  ]);
  const missing: StudioEmailsMissing = error ? "0068" : tagsProbe.error ? "0102" : null;
  const templates = ((data ?? []) as (Omit<StudioTemplate, "tags"> & { tags?: string[] | null })[]).map((t) => ({
    id: t.id,
    name: t.name,
    subject: t.subject,
    body: t.body,
    tags: t.tags ?? [],
    created_at: t.created_at,
    updated_at: t.updated_at,
    html: t.html ?? null,
  }));
  return { templates, customers: customers.count ?? 0, missing, sender: senderOf(settings, brandName).sender_name, sent30: sent.count ?? 0 };
}

export interface StudioTemplateFull extends StudioTemplate {
  /** The email builder's saved design, or null for a plain-text template. */
  design: unknown;
}

/** One template for the email builder. Null when it doesn't exist (or isn't this brand's). */
export async function getStudioTemplate(brandId: string, id: string): Promise<StudioTemplateFull | null> {
  const supabase = await createClient();
  const { data } = await supabase.from("email_templates").select("*").eq("brand_id", brandId).eq("id", id).maybeSingle();
  if (!data) return null;
  const t = data as StudioTemplate & { tags?: string[] | null; design?: unknown; html?: string | null };
  return { id: t.id, name: t.name, subject: t.subject, body: t.body, tags: t.tags ?? [], created_at: t.created_at, updated_at: t.updated_at, html: t.html ?? null, design: t.design ?? null };
}
