import type { Profile } from "@brandgills/shared";

// A brand can only post campaigns once it is on one of the membership plans
// the admin created (Admin → Membership Plans). Set BRAND_MEMBERSHIP_REQUIRED=off
// on the server to switch the rule off.

export const BRAND_MEMBERSHIP_PATH = "/brand/membership";

// Everything else in the brand portal is part of the membership plans; until a
// plan is bought only these general sections open (the wallet stays open so a
// plan and credits can be bought).
const GENERAL_PATHS = ["/brand/dashboard", "/brand/profile", "/brand/verification", "/brand/membership", "/brand/wallet", "/brand/billing", "/brand/notifications", "/brand/support", "/brand/calendar"];

export function isBrandGeneralPath(pathname: string): boolean {
  return GENERAL_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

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
