import "server-only";
import { headers } from "next/headers";
import { PORTAL_BASE_HEADER } from "@/lib/supabase/middleware";
import { businessTypeOf, type Profile } from "@brandgills/shared";

// Agency Portal (the Brand Portal at /agency/… for agencies) — server helpers.

/** True when this page is being served at an /agency/… URL (set by middleware). */
export async function isAgencyPortal(): Promise<boolean> {
  return (await headers()).get(PORTAL_BASE_HEADER) === "agency";
}

/** What the account is called on screen: "Agency" for an agency's own workspace, otherwise "Brand" (incl. an agency's client brands). */
export function orgLabel(profile: Pick<Profile, "metadata">): "Agency" | "Brand" {
  return businessTypeOf(profile.metadata) === "agency" ? "Agency" : "Brand";
}
