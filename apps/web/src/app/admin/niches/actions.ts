"use server";

import { revalidatePath } from "next/cache";
import { mergePlatformSettings, type NicheItem } from "@brandgills/shared";
import { requireRole } from "@/lib/auth/require-role";
import { logAdminAction } from "@/lib/admin/audit";
import { createAdminClient } from "@/lib/supabase/admin";
import { invalidatePlatformSettings } from "@/lib/platform-settings";
import { getNicheUsage } from "@/lib/niches";

export type NicheResult = { error: string } | { items: NicheItem[] };

const clean = (name: string) => String(name ?? "").replace(/\s+/g, " ").trim();
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

function nameProblem(name: string, items: NicheItem[], except?: string): string | null {
  if (name.length < 2) return "A niche name needs at least 2 letters.";
  if (name.length > 60) return "Keep the name under 60 letters.";
  if (same(name, "other")) return '"Other" is always at the end of the list, so it doesn\'t need adding.';
  const twin = items.find((n) => same(n.name, name) && !(except && same(n.name, except)));
  if (!twin) return null;
  return twin.hidden ? `"${twin.name}" already exists but is hidden. Show it from the list.` : `"${twin.name}" is already in the list.`;
}

async function readSettings() {
  const db = createAdminClient();
  const { data, error } = await db.from("platform_settings").select("settings").eq("id", true).maybeSingle();
  if (error) throw new Error(error.message);
  const stored = (data?.settings ?? {}) as Record<string, unknown>;
  return { db, stored, items: mergePlatformSettings(stored).niches.items };
}

async function saveItems(items: NicheItem[], adminId: string, action: string, name: string): Promise<NicheResult> {
  const { db, stored } = await readSettings();
  const { error } = await db
    .from("platform_settings")
    .upsert({ id: true, settings: { ...stored, niches: { items } }, updated_at: new Date().toISOString(), updated_by: adminId });
  if (error) return { error: error.message };
  invalidatePlatformSettings();
  await logAdminAction(adminId, `niche.${action}`, { entityType: "niche", entityId: name });
  for (const path of ["/admin/niches", "/brand/campaigns/new", "/creator/campaigns", "/creator/collaborations", "/creator/profile/edit"]) revalidatePath(path);
  return { items };
}

export async function addNiche(rawName: string): Promise<NicheResult> {
  const admin = await requireRole("admin");
  const name = clean(rawName);
  const { items } = await readSettings();
  const problem = nameProblem(name, items);
  if (problem) return { error: problem };
  return saveItems([...items, { name, hidden: false }], admin.id, "add", name);
}

export async function setNicheHidden(name: string, hidden: boolean): Promise<NicheResult> {
  const admin = await requireRole("admin");
  const { items } = await readSettings();
  if (!items.some((n) => n.name === name)) return { error: "This niche no longer exists. Refresh the page." };
  return saveItems(items.map((n) => (n.name === name ? { ...n, hidden } : n)), admin.id, hidden ? "hide" : "show", name);
}

/** A new name also reaches every campaign and creator profile using the old one. */
export async function renameNiche(oldName: string, rawName: string): Promise<NicheResult> {
  const admin = await requireRole("admin");
  const name = clean(rawName);
  const { db, items } = await readSettings();
  if (!items.some((n) => n.name === oldName)) return { error: "This niche no longer exists. Refresh the page." };
  const problem = nameProblem(name, items, oldName);
  if (problem) return { error: problem };
  if (name === oldName) return { items };

  const { error: campaignError } = await db.from("campaigns").update({ category: name }).eq("category", oldName);
  if (campaignError) return { error: campaignError.message };
  const { data: creators, error: readError } = await db.from("creator_profiles").select("profile_id, categories").contains("categories", [oldName]);
  if (readError) return { error: readError.message };
  for (const c of (creators ?? []) as { profile_id: string; categories: string[] }[]) {
    const categories = Array.from(new Set(c.categories.map((x) => (x === oldName ? name : x))));
    const { error } = await db.from("creator_profiles").update({ categories }).eq("profile_id", c.profile_id);
    if (error) return { error: error.message };
  }
  return saveItems(items.map((n) => (n.name === oldName ? { ...n, name } : n)), admin.id, "rename", `${oldName} → ${name}`);
}

/** Only a niche nothing uses can go; one in use is hidden instead, so old campaigns keep their label. */
export async function deleteNiche(name: string): Promise<NicheResult> {
  const admin = await requireRole("admin");
  const { items } = await readSettings();
  const used = (await getNicheUsage()).get(name.trim().toLowerCase());
  if (used && used.campaigns + used.creators > 0) return { error: `"${name}" is in use. Hide it instead.` };
  return saveItems(items.filter((n) => n.name !== name), admin.id, "delete", name);
}
