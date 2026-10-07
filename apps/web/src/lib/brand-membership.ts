import type { Profile } from "@brandgills/shared";

// A brand can only post campaigns once it is on one of the membership plans
// the admin created (Admin → Membership Plans). Set BRAND_MEMBERSHIP_REQUIRED=off
// on the server to switch the rule off.

export const MEMBERSHIP_REQUIRED_MESSAGE = "Choose a membership plan to start creating campaigns.";

export function hasActiveMembership(profile: Pick<Profile, "membership_plan" | "membership_expires_at">): boolean {
  return !!profile.membership_plan && !!profile.membership_expires_at && new Date(profile.membership_expires_at).getTime() > Date.now();
}

/** True when this brand has to pick a plan before it can create a campaign. */
export function brandNeedsMembership(profile: Pick<Profile, "account_type" | "membership_plan" | "membership_expires_at">): boolean {
  if (process.env.BRAND_MEMBERSHIP_REQUIRED === "off") return false;
  if (profile.account_type !== "brand" && profile.account_type !== "agency") return false;
  return !hasActiveMembership(profile);
}
