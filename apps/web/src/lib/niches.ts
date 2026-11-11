import { createAdminClient } from "@/lib/supabase/admin";
import { getPlatformSettings } from "@/lib/platform-settings";

// The niche list is kept by admins (Admin → Niches) and stored in the platform settings.

/** The niches people can pick, A to Z. Hidden ones are left out. */
export async function getNicheNames(): Promise<string[]> {
  const { niches } = await getPlatformSettings();
  return niches.items
    .filter((n) => !n.hidden)
    .map((n) => n.name)
    .sort((a, b) => a.localeCompare(b));
}

const key = (name: string) => name.trim().toLowerCase();

/** How many campaigns and creators use each niche, across the whole platform. Keys are lower case. */
export async function getNicheUsage(): Promise<Map<string, { campaigns: number; creators: number }>> {
  const admin = createAdminClient();
  const [{ data: campaigns }, { data: creators }] = await Promise.all([
    admin.from("campaigns").select("category").not("category", "is", null).limit(20000),
    admin.from("creator_profiles").select("categories").limit(20000),
  ]);
  const usage = new Map<string, { campaigns: number; creators: number }>();
  const entry = (name: string) => {
    const found = usage.get(key(name));
    if (found) return found;
    const fresh = { campaigns: 0, creators: 0 };
    usage.set(key(name), fresh);
    return fresh;
  };
  for (const c of (campaigns ?? []) as { category: string }[]) entry(c.category).campaigns += 1;
  for (const c of (creators ?? []) as { categories: string[] | null }[]) {
    for (const name of new Set(c.categories ?? [])) entry(name).creators += 1;
  }
  return usage;
}
