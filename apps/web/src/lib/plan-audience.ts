import { businessTypeOf, type Profile } from "@brandgills/shared";

// Who a membership plan is for: Creator, Brand, Agency, or Everyone.
// An agency is a brand account whose business type is "agency" (or an
// account created as "agency").

export type PlanAudienceKind = "creator" | "brand" | "agency";

export function planAudienceOf(profile: Pick<Profile, "account_type" | "metadata">): PlanAudienceKind | null {
  if (profile.account_type === "creator") return "creator";
  if (profile.account_type === "agency") return "agency";
  if (profile.account_type === "brand") return businessTypeOf(profile.metadata) === "agency" ? "agency" : "brand";
  return null;
}

/** The plan audiences this account may buy from (its own, and "all"). */
export function planAudiencesFor(profile: Pick<Profile, "account_type" | "metadata">): string[] {
  const own = planAudienceOf(profile);
  return own ? [own, "all"] : ["all"];
}

export function planFits(plan: { audience: string }, profile: Pick<Profile, "account_type" | "metadata">): boolean {
  return planAudiencesFor(profile).includes(plan.audience);
}
