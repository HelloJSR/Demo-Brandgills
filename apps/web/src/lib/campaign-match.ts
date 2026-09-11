// Deterministic mock fit score — not a real model call. Swap this for a real
// eligibility/fit score once matching is wired up; keep the same 0-100
// return shape so callers don't need to change. Lives in a plain module (no
// "use client"/server-only markers) so both client and server components can
// call it directly.
export function mockMatchScore(campaignId: string, followers: number): number {
  const seed = campaignId.charCodeAt(0) + campaignId.charCodeAt(campaignId.length - 1) + followers;
  return 76 + (seed % 21); // 76-96%
}
