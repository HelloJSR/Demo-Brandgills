"use server";

import { revalidatePath } from "next/cache";
import type { Profile } from "@brandgills/shared";
import { createClient } from "@/lib/supabase/server";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { currentWorkspaceRole, getActor } from "@/lib/workspace";
import { STARTER_BODY, cleanTag, tagsOf, type OkResult, type StudioDesignInput, type StudioTemplate, type TemplateResult } from "@/lib/content-studio/email-types";

// Write side of AI Content Studio → Emails. The templates are the Email Marketing
// suite's (email_templates), so both places stay in step. RLS checks every write too.

const PATH = "/brand/ai-studio/emails";
const COLUMNS = "id, name, subject, body, tags, created_at, updated_at";

type Ctx = { profile: Profile; personId: string; supabase: Awaited<ReturnType<typeof createClient>> };

async function ctx(): Promise<Ctx | { error: string }> {
  const profile = await getCurrentProfile();
  if (profile.account_type !== "brand" && profile.account_type !== "agency") return { error: "Email templates are for brand accounts." };
  const role = await currentWorkspaceRole();
  if (role === "viewer") return { error: "Your role can view templates but not change them. Ask a workspace admin for editor access." };
  const actor = await getActor();
  return { profile, personId: actor?.id ?? profile.id, supabase: await createClient() };
}

const text = (v: unknown, max: number) => String(v ?? "").trim().slice(0, max);
const refresh = () => {
  revalidatePath(PATH);
  revalidatePath("/brand/marketing/email", "layout");
};

function dbError(msg: string | undefined): string {
  if (!msg) return "Couldn't save. Please try again.";
  if (/duplicate|unique/i.test(msg)) return "You already have a template with that name.";
  if (/column .*tags|tags.*(does not exist|schema cache)/i.test(msg)) return "Template tags need a database update (migration 0102) first.";
  if (/email_templates/.test(msg) && /(does not exist|schema cache|not find)/i.test(msg)) return "Email templates need the Email Marketing database update (migration 0068) first.";
  return "Couldn't save. Please try again.";
}

/** Step one of a new template: just the name. The editor opens next with a starter message. */
export async function createStudioTemplate(name: string): Promise<TemplateResult> {
  const c = await ctx();
  if ("error" in c) return { error: c.error };
  const clean = text(name, 80);
  if (clean.length < 2) return { error: "Give the template a name (at least 2 letters)." };
  const { data, error } = await c.supabase
    .from("email_templates")
    .insert({ brand_id: c.profile.id, name: clean, subject: clean, body: STARTER_BODY, created_by: c.personId })
    .select(COLUMNS)
    .single<StudioTemplate>();
  if (error || !data) return { error: dbError(error?.message) };
  refresh();
  return { template: { ...data, tags: data.tags ?? [] } };
}

export async function saveStudioTemplate(id: string, input: { name: string; subject: string; body: string; tags: string[] }): Promise<TemplateResult> {
  const c = await ctx();
  if ("error" in c) return { error: c.error };
  const name = text(input.name, 80);
  const subject = text(input.subject, 200);
  const body = text(input.body, 5000);
  if (name.length < 2) return { error: "Give the template a name (at least 2 letters)." };
  if (!subject) return { error: "Add a subject line." };
  if (!body) return { error: "Write the email first." };
  const { data, error } = await c.supabase
    .from("email_templates")
    .update({ name, subject, body, tags: tagsOf(input.tags), updated_at: new Date().toISOString() })
    .eq("id", String(id))
    .eq("brand_id", c.profile.id)
    .select(COLUMNS)
    .single<StudioTemplate>();
  if (error || !data) return { error: error ? dbError(error.message) : "That template no longer exists." };
  refresh();
  return { template: { ...data, tags: data.tags ?? [] } };
}

export async function duplicateStudioTemplate(id: string): Promise<TemplateResult> {
  const c = await ctx();
  if ("error" in c) return { error: c.error };
  const { data: src } = await c.supabase.from("email_templates").select(COLUMNS).eq("id", String(id)).eq("brand_id", c.profile.id).maybeSingle<StudioTemplate>();
  if (!src) return { error: "That template no longer exists." };
  // "Name (copy)", then "Name (copy 2)", … until the name is free.
  const base = `${src.name.slice(0, 66)} (copy`;
  for (let n = 1; n <= 20; n++) {
    const name = `${base}${n === 1 ? "" : ` ${n}`})`;
    const { data, error } = await c.supabase
      .from("email_templates")
      .insert({ brand_id: c.profile.id, name, subject: src.subject, body: src.body, tags: src.tags ?? [], created_by: c.personId })
      .select(COLUMNS)
      .single<StudioTemplate>();
    if (data) {
      refresh();
      return { template: { ...data, tags: data.tags ?? [] } };
    }
    if (!error || !/duplicate|unique/i.test(error.message)) return { error: dbError(error?.message) };
  }
  return { error: "Rename some of the copies first, then try again." };
}

export async function deleteStudioTemplate(id: string): Promise<OkResult> {
  const c = await ctx();
  if ("error" in c) return { error: c.error };
  const { data, error } = await c.supabase.from("email_templates").delete().eq("id", String(id)).eq("brand_id", c.profile.id).select("id");
  if (error) return { error: dbError(error.message) };
  if (!data?.length) return { error: "That template no longer exists." };
  refresh();
  return { ok: true };
}

/** Manage Tags: renames a tag on every template that has it (`to` empty = remove the tag everywhere). */
export async function renameTemplateTag(from: string, to: string): Promise<OkResult> {
  const c = await ctx();
  if ("error" in c) return { error: c.error };
  const old = cleanTag(from);
  const next = cleanTag(to);
  if (!old) return { error: "Pick a tag." };
  const { data, error } = await c.supabase.from("email_templates").select("id, tags").eq("brand_id", c.profile.id).contains("tags", [old]);
  if (error) return { error: dbError(error.message) };
  for (const row of (data ?? []) as { id: string; tags: string[] }[]) {
    const tags = tagsOf(row.tags.flatMap((t) => (t === old ? (next ? [next] : []) : [t])));
    const { error: e } = await c.supabase.from("email_templates").update({ tags }).eq("id", row.id).eq("brand_id", c.profile.id);
    if (e) return { error: dbError(e.message) };
  }
  refresh();
  const n = data?.length ?? 0;
  return { ok: true, message: next ? `Renamed on ${n} template${n === 1 ? "" : "s"}` : `Removed from ${n} template${n === 1 ? "" : "s"}` };
}

// ---------------------------------------------------------------------------
// Email builder: saves the design, the finished HTML and a plain-text body.
// ---------------------------------------------------------------------------

const MAX_HTML = 400_000;
const MAX_DESIGN = 400_000;

function cleanDesign(input: StudioDesignInput): { row: Record<string, unknown> } | { error: string } {
  const name = text(input.name, 80);
  const subject = text(input.subject, 200);
  if (name.length < 2) return { error: "Give the template a name (at least 2 letters)." };
  if (!subject) return { error: "Add a subject line (Details tab)." };
  const html = String(input.html ?? "");
  if (!html.trim()) return { error: "The email is empty." };
  if (html.length > MAX_HTML) return { error: "This email is too large to save. Remove some blocks or images." };
  let design: unknown;
  try {
    const raw = JSON.stringify(input.design ?? null);
    if (raw.length > MAX_DESIGN) return { error: "This design is too large to save." };
    design = JSON.parse(raw);
  } catch {
    return { error: "The design couldn't be read. Please try again." };
  }
  const preview = text(input.preview, 200);
  // The plain-text body is what text-only campaigns and automations send.
  const body = (text(input.text, 5000) || subject).slice(0, 5000);
  const merged = design && typeof design === "object" ? { ...(design as Record<string, unknown>), previewText: preview } : design;
  return { row: { name, subject, body, html, design: merged, updated_at: new Date().toISOString() } };
}

const designError = (msg: string | undefined) =>
  msg && /(design|html)/i.test(msg) && /(does not exist|schema cache|column)/i.test(msg) ? "The email builder needs one database update (migration 0104) first." : dbError(msg);

export async function saveStudioDesign(id: string, input: StudioDesignInput): Promise<TemplateResult> {
  const c = await ctx();
  if ("error" in c) return { error: c.error };
  const v = cleanDesign(input);
  if ("error" in v) return { error: v.error };
  const { data, error } = await c.supabase.from("email_templates").update(v.row).eq("id", String(id)).eq("brand_id", c.profile.id).select(COLUMNS).single<StudioTemplate>();
  if (error || !data) return { error: error ? designError(error.message) : "That template no longer exists." };
  refresh();
  return { template: { ...data, tags: data.tags ?? [] } };
}

/** "Save as a copy": a new template with this design, named "… (copy)". */
export async function saveStudioDesignCopy(input: StudioDesignInput): Promise<TemplateResult> {
  const c = await ctx();
  if ("error" in c) return { error: c.error };
  const v = cleanDesign(input);
  if ("error" in v) return { error: v.error };
  const base = `${String(v.row.name).slice(0, 66)} (copy`;
  for (let n = 1; n <= 20; n++) {
    const name = `${base}${n === 1 ? "" : ` ${n}`})`;
    const { data, error } = await c.supabase
      .from("email_templates")
      .insert({ ...v.row, name, brand_id: c.profile.id, created_by: c.personId })
      .select(COLUMNS)
      .single<StudioTemplate>();
    if (data) {
      refresh();
      return { template: { ...data, tags: data.tags ?? [] } };
    }
    if (!error || !/duplicate|unique/i.test(error.message)) return { error: designError(error?.message) };
  }
  return { error: "Rename some of the copies first, then try again." };
}
