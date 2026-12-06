// Influencer tiers (Starter, Nano, Micro …): the follower-count bands a brand
// picks as a campaign's creator requirement, the Find Creators quick filters and
// the reports. Admin → Influencer Tiers edits them (stored in
// platform_settings.settings.follower_tiers); this file is the shape and the
// maths, safe for client components too.
//
// Each tier only has a starting follower count: it runs up to where the next
// tier starts, and the last one has no top. So the bands never overlap or leave
// a gap. A campaign stores the tier's `value`, which never changes, so renaming
// a tier or moving its start shows up on every campaign at once.

export interface FollowerTier {
  /** Stable key saved on campaigns (campaigns.follower_tier). */
  value: string;
  name: string;
  /** Followers this tier starts at. */
  min: number;
  /** Off: brands can't pick it for new campaigns and it leaves the filters. */
  active: boolean;
}

/** A tier with its band worked out: up to `max` followers (null = no top). */
export interface FollowerTierBand extends FollowerTier {
  max: number | null;
  label: string;
}

export const DEFAULT_FOLLOWER_TIER_LIST: FollowerTier[] = [
  { value: "starter", name: "Starter", min: 0, active: true },
  { value: "nano", name: "Nano", min: 1_000, active: true },
  { value: "micro", name: "Micro", min: 10_000, active: true },
  { value: "mid", name: "Mid", min: 50_000, active: true },
  { value: "macro", name: "Macro", min: 250_000, active: true },
  { value: "mega", name: "Mega", min: 1_000_000, active: true },
];

export const MAX_FOLLOWER_TIERS = 12;

/** 1000 → "1K", 250000 → "250K", 1500000 → "1.5M". */
export function fmtFollowerCount(n: number): string {
  const short = (v: number) => String(Math.round(v * 10) / 10);
  if (n >= 1_000_000) return `${short(n / 1_000_000)}M`;
  if (n >= 1_000) return `${short(n / 1_000)}K`;
  return String(n);
}

/** Cleans whatever is stored: valid tiers only, unique values and starts, lowest first. */
export function parseFollowerTiers(raw: unknown): FollowerTier[] {
  if (!Array.isArray(raw)) return DEFAULT_FOLLOWER_TIER_LIST;
  const seenValue = new Set<string>();
  const seenMin = new Set<number>();
  const out: FollowerTier[] = [];
  for (const r of raw as Partial<FollowerTier>[]) {
    const value = typeof r?.value === "string" ? r.value.trim() : "";
    const name = typeof r?.name === "string" ? r.name.replace(/\s+/g, " ").trim().slice(0, 40) : "";
    const min = Math.max(0, Math.round(Number(r?.min)));
    if (!value || !name || !Number.isFinite(min) || seenValue.has(value) || seenMin.has(min)) continue;
    seenValue.add(value);
    seenMin.add(min);
    out.push({ value, name, min, active: r?.active !== false });
  }
  return out.length ? out.sort((a, b) => a.min - b.min).slice(0, MAX_FOLLOWER_TIERS) : DEFAULT_FOLLOWER_TIER_LIST;
}

/** Every tier with its top and its label, e.g. "Nano (1K – 10K)" and "Mega (1M+)". */
export function followerTierBands(tiers: FollowerTier[]): FollowerTierBand[] {
  const sorted = [...tiers].sort((a, b) => a.min - b.min);
  return sorted.map((t, i) => {
    const next = sorted[i + 1];
    const max = next ? next.min : null;
    const label = max === null ? `${t.name} (${fmtFollowerCount(t.min)}+)` : `${t.name} (${fmtFollowerCount(t.min)} – ${fmtFollowerCount(max)})`;
    return { ...t, max, label };
  });
}

/** value → label, for showing a campaign's saved tier. */
export function followerTierLabels(tiers: FollowerTier[]): Record<string, string> {
  return Object.fromEntries(followerTierBands(tiers).map((t) => [t.value, t.label]));
}

/** Followers a tier covers: from `min` up to (not including) `max`. */
export function followerTierRange(tiers: FollowerTier[], value: string | null | undefined): { min: number; max: number | null } | null {
  if (!value) return null;
  const band = followerTierBands(tiers).find((t) => t.value === value);
  return band ? { min: band.min, max: band.max } : null;
}

/** Which tier a follower count falls in (the highest tier it has reached). */
export function followerTierFor(count: number, tiers: FollowerTier[]): string {
  const sorted = [...tiers].sort((a, b) => a.min - b.min);
  let hit = sorted[0]?.value ?? "";
  for (const t of sorted) if (count >= t.min) hit = t.value;
  return hit;
}
