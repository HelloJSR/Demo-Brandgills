import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { creatorGateApplies } from "@/lib/creator-gate";

// Brands only see creators BrandGills has verified. A new creator (one the
// verification gate applies to, see creator-gate.ts) stays out of discovery,
// profile pages, the public media kit and invitations until an admin approves
// their documents. Creators who joined before the gate are unaffected.

/** Of these creators, the ones brands must not see yet. */
export async function creatorsHiddenFromBrands(ids: string[]): Promise<Set<string>> {
  if (ids.length === 0 || process.env.CREATOR_VERIFICATION_GATE === "off") return new Set();
  const admin = createAdminClient();
  const { data: unverified } = await admin.from("creator_profiles").select("profile_id").in("profile_id", ids).neq("verification_status", "verified");
  const unverifiedIds = (unverified ?? []).map((r) => r.profile_id as string);
  if (unverifiedIds.length === 0) return new Set();
  const { data: owners } = await admin.from("profiles").select("id, created_at").in("id", unverifiedIds);
  return new Set((owners ?? []).filter((p) => creatorGateApplies(p.created_at as string)).map((p) => p.id as string));
}

export async function isCreatorHiddenFromBrands(creatorId: string): Promise<boolean> {
  return (await creatorsHiddenFromBrands([creatorId])).has(creatorId);
}
