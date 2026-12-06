"use server";

import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth/require-role";
import { logAdminAction } from "@/lib/admin/audit";
import { createAdminClient } from "@/lib/supabase/admin";
import { DEFAULT_FOLLOWER_TIER_LIST, MAX_FOLLOWER_TIERS, parseFollowerTiers, type FollowerTier } from "@/lib/follower-tiers";
import { invalidateFollowerTiers, tierUsage } from "@/lib/follower-tiers-server";

// Admin → Influencer Tiers: saves the whole list at once into
// platform_settings.settings.follower_tiers.

export type TierDraft = { value: string | null; name: string; min: number | string; active: boolean };
export type TierResult = { error: string } | { tiers: FollowerTier[] };

const slug = (name: string) =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 24) || "tier";

async function save(tiers: FollowerTier[], adminId: string, action: string): Promise<TierResult> {
  const db = createAdminClient();
  const { data, error: readError } = await db.from("platform_settings").select("settings").eq("id", true).maybeSingle();
  if (readError) return { error: readError.message };
  const stored = (data?.settings ?? {}) as Record<string, unknown>;
  const { error } = await db
    .from("platform_settings")
    .upsert({ id: true, settings: { ...stored, follower_tiers: tiers }, updated_at: new Date().toISOString(), updated_by: adminId });
  if (error) return { error: error.message };
  invalidateFollowerTiers();
  await logAdminAction(adminId, `follower_tiers.${action}`, { entityType: "settings", entityId: "follower_tiers", notes: tiers.map((t) => `${t.name} ${t.min}+${t.active ? "" : " (off)"}`).join(", ") });
  for (const path of ["/admin/follower-tiers", "/brand/campaigns/new", "/brand/discovery", "/brand/campaigns", "/creator/campaigns", "/brand/reports"]) revalidatePath(path);
  return { tiers };
}

export async function saveFollowerTiers(drafts: TierDraft[]): Promise<TierResult> {
  const admin = await requireRole("admin");
  const current = await (async () => {
    const { data } = await createAdminClient().from("platform_settings").select("settings").eq("id", true).maybeSingle();
    return parseFollowerTiers((data?.settings as Record<string, unknown> | null)?.follower_tiers);
  })();

  if (!Array.isArray(drafts) || drafts.length === 0) return { error: "Keep at least one tier." };
  if (drafts.length > MAX_FOLLOWER_TIERS) return { error: `Up to ${MAX_FOLLOWER_TIERS} tiers.` };

  const names = new Set<string>();
  const mins = new Set<number>();
  const values = new Set<string>();
  const out: FollowerTier[] = [];
  for (const d of drafts) {
    const name = String(d.name ?? "").replace(/\s+/g, " ").trim();
    if (name.length < 2) return { error: "Every tier needs a name (at least 2 letters)." };
    if (name.length > 40) return { error: `"${name.slice(0, 20)}…": keep the name under 40 letters.` };
    if (names.has(name.toLowerCase())) return { error: `Two tiers are called "${name}". Give each tier its own name.` };
    names.add(name.toLowerCase());
    const rawMin = String(d.min ?? "").replace(/[,\s]/g, "");
    const min = Number(rawMin);
    if (rawMin === "" || !Number.isInteger(min) || min < 0) return { error: `"${name}": enter the follower count it starts at (a whole number, 0 or more).` };
    if (min > 1_000_000_000) return { error: `"${name}": that follower count is too high.` };
    if (mins.has(min)) return { error: `Two tiers start at ${min.toLocaleString("en-US")} followers. Each tier needs its own starting count.` };
    mins.add(min);
    // Existing tiers keep their saved key (campaigns point to it); new ones get one from the name.
    let value = d.value && current.some((t) => t.value === d.value) ? d.value : null;
    if (!value) {
      const base = slug(name);
      value = base;
      for (let i = 2; values.has(value) || current.some((t) => t.value === value) || drafts.some((x) => x.value === value); i++) value = `${base}_${i}`;
    }
    if (values.has(value)) return { error: "Two rows point to the same tier. Refresh the page and try again." };
    values.add(value);
    out.push({ value, name, min, active: d.active !== false });
  }
  out.sort((a, b) => a.min - b.min);
  if (out[0].min !== 0) return { error: "The first tier has to start at 0 followers, so every creator falls in a tier." };
  if (!out.some((t) => t.active)) return { error: "Keep at least one tier switched on." };

  const removed = current.filter((t) => !values.has(t.value));
  if (removed.length) {
    const usage = await tierUsage();
    const used = removed.filter((t) => (usage[t.value] ?? 0) > 0);
    if (used.length) return { error: `"${used[0].name}" is used by ${usage[used[0].value]} campaign${usage[used[0].value] === 1 ? "" : "s"}, so it can't be deleted. Switch it off instead.` };
  }
  return save(out, admin.id, "save");
}

export async function resetFollowerTiers(): Promise<TierResult> {
  const admin = await requireRole("admin");
  const usage = await tierUsage();
  const known = new Set(DEFAULT_FOLLOWER_TIER_LIST.map((t) => t.value));
  const stranded = Object.keys(usage).filter((v) => !known.has(v));
  if (stranded.length) return { error: "Some campaigns use a tier you added, so the list can't go back to the default. Edit the tiers instead." };
  return save(DEFAULT_FOLLOWER_TIER_LIST, admin.id, "reset");
}
