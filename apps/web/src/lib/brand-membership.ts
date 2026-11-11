import type { Profile } from "@brandgills/shared";

// A brand can only post campaigns once it is on one of the membership plans
// the admin created (Admin → Membership Plans). Set BRAND_MEMBERSHIP_REQUIRED=off
// on the server to switch the rule off.

export const BRAND_MEMBERSHIP_PATH = "/brand/membership";

// Everything else in the brand portal is part of the membership plans; until a
// plan is bought only these general sections open (the wallet stays open so a
// plan and credits can be bought).
const GENERAL_PATHS = ["/brand/ai-marketing", "/brand/dashboard", "/brand/profile", "/brand/verification", "/brand/membership", "/brand/wallet", "/brand/credits", "/brand/billing", "/brand/notifications", "/brand/support", "/brand/calendar", "/brand/learn"];

// DEV ONLY (NEXT_PUBLIC_DEV_OPEN_PATHS=/brand/marketing in .env.local): sections that
// open on a local server without a membership plan. Always ignored in production.
const DEV_OPEN_PATHS =
  process.env.NODE_ENV === "production"
    ? []
    : (process.env.NEXT_PUBLIC_DEV_OPEN_PATHS ?? "")
        .split(",")
        .map((p) => p.trim())
        .filter(Boolean);

export function isBrandGeneralPath(pathname: string): boolean {
  return [...GENERAL_PATHS, ...DEV_OPEN_PATHS].some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

// Creators work the same way: everything that is part of the plans stays locked
// until a plan is bought. Profile, social accounts, wallet, billing, notifications,
// events and support are general and always open.
export const CREATOR_MEMBERSHIP_PATH = "/creator/membership";
const CREATOR_GENERAL_PATHS = [
  "/creator/ai-marketing",
  "/creator/dashboard",
  "/creator/profile",
  "/creator/portfolio",
  "/creator/media-kit",
  "/creator/verification",
  "/creator/social",
  "/creator/membership",
  "/creator/wallet",
  "/creator/credits",
  "/creator/earnings",
  "/creator/billing",
  "/creator/notifications",
  "/creator/support",
  "/creator/calendar",
  "/creator/learn",
];

export function isCreatorGeneralPath(pathname: string): boolean {
  return CREATOR_GENERAL_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

/** Sections that stay open without a plan, for either portal. */
export function isGeneralPath(portal: string, pathname: string): boolean {
  return portal === "creator" ? isCreatorGeneralPath(pathname) : isBrandGeneralPath(pathname);
}

/** Where the "choose a plan" screen lives in each portal. */
export function membershipPathFor(portal: string): string {
  return portal === "creator" ? CREATOR_MEMBERSHIP_PATH : BRAND_MEMBERSHIP_PATH;
}

/** True when this creator has to buy a plan before the plan sections open. CREATOR_MEMBERSHIP_REQUIRED=off switches it off. */
export function creatorNeedsMembership(profile: Pick<Profile, "account_type" | "membership_plan" | "membership_expires_at">): boolean {
  if (process.env.CREATOR_MEMBERSHIP_REQUIRED === "off") return false;
  if (profile.account_type !== "creator") return false;
  return !hasActiveMembership(profile);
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
