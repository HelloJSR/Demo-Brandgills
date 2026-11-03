// New creators only get the Verification section until their documents are
// submitted and approved by BrandGills; every other panel stays locked.
//
// Only creators who joined on or after CREATOR_GATE_FROM are gated, so
// accounts that already exist keep working exactly as before. To change the
// date set CREATOR_VERIFICATION_GATE_FROM (ISO date) on the server; to switch
// the gate off completely set CREATOR_VERIFICATION_GATE=off.

export const VERIFICATION_PATH = "/creator/verification";

const DEFAULT_GATE_FROM = "2026-10-07T00:00:00Z";

/** Server-side only (reads the environment). */
export function creatorGateApplies(createdAt: string | null | undefined): boolean {
  if (process.env.CREATOR_VERIFICATION_GATE === "off") return false;
  const from = new Date(process.env.CREATOR_VERIFICATION_GATE_FROM || DEFAULT_GATE_FROM).getTime();
  const created = createdAt ? new Date(createdAt).getTime() : NaN;
  return Number.isFinite(created) && Number.isFinite(from) && created >= from;
}

/** What a not-yet-verified creator can open: Verification, and the Learn tutorials. */
export function isGateAllowedPath(pathname: string): boolean {
  return [VERIFICATION_PATH, "/creator/learn"].some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

export type GateStatus = "unverified" | "pending" | "rejected";

// Brands work the same way: while their business documents are being
// reviewed (profile status "pending_approval") they only get the Verification
// section of the brand portal; every other panel stays locked.
export const BRAND_VERIFICATION_PATH = "/brand/verification";

/** Verification, and the Learn tutorials, stay open while a brand waits for approval. */
export function isBrandGateAllowedPath(pathname: string): boolean {
  return [BRAND_VERIFICATION_PATH, "/brand/learn"].some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

/** The one section a not-yet-verified creator / brand can open. */
export function isGatePathAllowed(role: string, pathname: string): boolean {
  return role === "brand" ? isBrandGateAllowedPath(pathname) : isGateAllowedPath(pathname);
}
