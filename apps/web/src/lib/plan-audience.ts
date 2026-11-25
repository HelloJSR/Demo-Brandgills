import { businessTypeOf, type Profile } from "@brandgills/shared";

// Who a membership plan is for: Creator, Brand, Agency, any mix of them, or
// Everyone. A mix is stored as the kinds joined by commas in this order
// ("brand,agency"); all three together are stored as "all" (migration 0094).
// An agency is a brand account whose business type is "agency" (or an
// account created as "agency").

export type PlanAudienceKind = "creator" | "brand" | "agency";

export const PLAN_AUDIENCE_KINDS: PlanAudienceKind[] = ["creator", "brand", "agency"];
const KIND_LABEL: Record<PlanAudienceKind, string> = { creator: "Creator", brand: "Brand", agency: "Agency" };

/** Every value a plan's audience can hold. */
export const PLAN_AUDIENCE_VALUES = ["creator", "brand", "agency", "all", "creator,brand", "creator,agency", "brand,agency"];

/** The account kinds a stored audience covers ("all" covers every kind). */
export function audienceKinds(audience: string | null | undefined): PlanAudienceKind[] {
  if (!audience || audience === "all") return [...PLAN_AUDIENCE_KINDS];
  const parts = audience.split(",");
  return PLAN_AUDIENCE_KINDS.filter((k) => parts.includes(k));
}

/** The value to store for the ticked kinds ("" when none is ticked). */
export function audienceFromKinds(kinds: string[]): string {
  const list = PLAN_AUDIENCE_KINDS.filter((k) => kinds.includes(k));
  if (list.length === PLAN_AUDIENCE_KINDS.length) return "all";
  return list.join(",");
}

/** "Everyone", "Brand", "Brand + Agency" … */
export function audienceLabel(audience: string | null | undefined): string {
  if (!audience || audience === "all") return "Everyone";
  return audienceKinds(audience).map((k) => KIND_LABEL[k]).join(" + ") || "Everyone";
}

export function planAudienceOf(profile: Pick<Profile, "account_type" | "metadata">): PlanAudienceKind | null {
  if (profile.account_type === "creator") return "creator";
  if (profile.account_type === "agency") return "agency";
  if (profile.account_type === "brand") return businessTypeOf(profile.metadata) === "agency" ? "agency" : "brand";
  return null;
}

/** The plan audiences this account may buy from (its own, the mixes that hold it, and "all"). */
export function planAudiencesFor(profile: Pick<Profile, "account_type" | "metadata">): string[] {
  const own = planAudienceOf(profile);
  return own ? PLAN_AUDIENCE_VALUES.filter((v) => audienceKinds(v).includes(own)) : ["all"];
}

export function planFits(plan: { audience: string }, profile: Pick<Profile, "account_type" | "metadata">): boolean {
  return planAudiencesFor(profile).includes(plan.audience);
}
