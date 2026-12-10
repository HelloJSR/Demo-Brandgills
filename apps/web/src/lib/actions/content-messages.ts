"use server";

import { revalidatePath } from "next/cache";
import type { Profile } from "@brandgills/shared";
import { createClient } from "@/lib/supabase/server";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { currentWorkspaceRole } from "@/lib/workspace";
import { cleanTag, tagsOf, type OkResult } from "@/lib/content-studio/email-types";

// Write side of AI Content Studio → Messaging: the studio's tags on WhatsApp templates.
// Creating, deleting and review status use the WhatsApp suite's own actions.

const PATH = "/brand/ai-studio/messaging";

type Ctx = { profile: Profile; supabase: Awaited<ReturnType<typeof createClient>> };

async function ctx(): Promise<Ctx | { error: string }> {
  const profile = await getCurrentProfile();
  if (profile.account_type !== "brand" && profile.account_type !== "agency") return { error: "Messaging is for brand accounts." };
  if ((await currentWorkspaceRole()) === "viewer") return { error: "Your role can view messages but not change them. Ask a workspace admin for editor access." };
  return { profile, supabase: await createClient() };
}

const dbError = (msg: string | undefined) =>
  msg && /column .*tags|tags.*(does not exist|schema cache)/i.test(msg) ? "Message tags need a database update (migration 0103) first." : "Couldn't save. Please try again.";

const refresh = () => {
  // "layout": the Messaging tab and its pages below (Messages, Contacts, Campaigns).
  revalidatePath(PATH, "layout");
  revalidatePath("/brand/marketing/whatsapp", "layout");
};

export async function setMessageTags(id: string, tags: string[]): Promise<OkResult> {
  const c = await ctx();
  if ("error" in c) return { error: c.error };
  const { data, error } = await c.supabase.from("wa_templates").update({ tags: tagsOf(tags) }).eq("id", String(id)).eq("brand_id", c.profile.id).select("id");
  if (error) return { error: dbError(error.message) };
  if (!data?.length) return { error: "That message no longer exists." };
  refresh();
  return { ok: true };
}

/** Manage Tags: renames a tag on every message that has it (`to` empty = remove it everywhere). */
export async function renameMessageTag(from: string, to: string): Promise<OkResult> {
  const c = await ctx();
  if ("error" in c) return { error: c.error };
  const old = cleanTag(from);
  const next = cleanTag(to);
  if (!old) return { error: "Pick a tag." };
  const { data, error } = await c.supabase.from("wa_templates").select("id, tags").eq("brand_id", c.profile.id).contains("tags", [old]);
  if (error) return { error: dbError(error.message) };
  for (const row of (data ?? []) as { id: string; tags: string[] }[]) {
    const tags = tagsOf(row.tags.flatMap((t) => (t === old ? (next ? [next] : []) : [t])));
    const { error: e } = await c.supabase.from("wa_templates").update({ tags }).eq("id", row.id).eq("brand_id", c.profile.id);
    if (e) return { error: dbError(e.message) };
  }
  refresh();
  const n = data?.length ?? 0;
  return { ok: true, message: next ? `Renamed on ${n} message${n === 1 ? "" : "s"}` : `Removed from ${n} message${n === 1 ? "" : "s"}` };
}
