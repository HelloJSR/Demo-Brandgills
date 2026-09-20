// Deterministic mock fit score — not a real model call. Swap this for a real
// eligibility/fit score once matching is wired up; keep the same 0-100
// return shape so callers don't need to change. Lives in a plain module (no
// "use client"/server-only markers) so both client and server components can
// call it directly.
export function mockMatchScore(campaignId: string, followers: number): number {
  const seed = campaignId.charCodeAt(0) + campaignId.charCodeAt(campaignId.length - 1) + followers;
  return 76 + (seed % 21); // 76-96%
}

// Deterministic mock "fit" tags for a creator's application — same swap-out
// note as mockMatchScore above once a real AI read of the pitch/portfolio
// exists. Picks 3 unique tags from the pool, seeded off the application id
// so the same application always shows the same tags.
const APPLICATION_TAG_POOL = [
  "Perfect fit",
  "Good fit",
  "Highly engaged",
  "Creative",
  "Experienced",
  "Professional",
  "Quick turnaround",
  "Relevant audience",
  "Strong portfolio",
  "Open to discussion",
  "Great communicator",
] as const;

export function mockApplicationTags(seed: string): string[] {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  const pool = [...APPLICATION_TAG_POOL];
  const tags: string[] = [];
  for (let i = 0; i < 3 && pool.length > 0; i++) {
    const idx = (hash + i * 7) % pool.length;
    tags.push(pool.splice(idx, 1)[0]);
  }
  return tags;
}
