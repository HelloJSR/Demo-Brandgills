"use server";

import { createClient } from "@/lib/supabase/server";
import { getCurrentProfile } from "@/lib/auth/require-role";

// Ctrl+K search across the AI Content Studio: calendar content, email templates and
// WhatsApp messages, by name. Read-only, through RLS (the brand and its team).

export interface StudioHit {
  kind: "campaign" | "email" | "message";
  id: string;
  title: string;
  /** Calendar: ISO start time. Email: subject. Message: review status. */
  sub: string;
}

export async function searchStudio(query: string): Promise<StudioHit[]> {
  const q = String(query ?? "").trim().slice(0, 60);
  if (q.length < 2) return [];
  const profile = await getCurrentProfile();
  if (profile.account_type !== "brand" && profile.account_type !== "agency") return [];
  const supabase = await createClient();
  const like = `%${q.replace(/[\\%_]/g, (m) => `\\${m}`)}%`;
  const [cal, em, wa] = await Promise.all([
    supabase.from("content_campaigns").select("id, name, start_at").eq("brand_id", profile.id).ilike("name", like).order("start_at", { ascending: false }).limit(6),
    supabase.from("email_templates").select("id, name, subject").eq("brand_id", profile.id).ilike("name", like).limit(5),
    supabase.from("wa_templates").select("id, name, status").eq("brand_id", profile.id).ilike("name", like).limit(5),
  ]);
  return [
    ...((cal.data ?? []) as { id: string; name: string; start_at: string }[]).map((r) => ({ kind: "campaign" as const, id: r.id, title: r.name, sub: r.start_at })),
    ...((em.data ?? []) as { id: string; name: string; subject: string }[]).map((r) => ({ kind: "email" as const, id: r.id, title: r.name, sub: r.subject })),
    ...((wa.data ?? []) as { id: string; name: string; status: string }[]).map((r) => ({ kind: "message" as const, id: r.id, title: r.name, sub: r.status })),
  ];
}
