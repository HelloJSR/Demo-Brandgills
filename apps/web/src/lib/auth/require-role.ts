import { cache } from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { PROFILE_HEADER } from "@/lib/supabase/middleware";
import { dashboardPathFor, type AccountType, type Profile } from "@brandgills/shared";
import { inferCountryFromMobile } from "@/lib/currency";

// A layout and every page it renders each need the signed-in user's profile.
// Two optimizations here, both aimed at the same problem: this used to be a
// fresh auth.getUser() + profiles fetch on every single call, and
// requireRole() (layout) + getCurrentProfile() (every page under it) each
// called it — two full Supabase round-trips on top of what middleware
// already did.
//
// 1. React's cache() de-dupes calls within one request/render pass, so the
//    layout and page calls now share a single fetch.
// 2. Middleware already fetched and verified this exact profile for this
//    exact request (see updateSession()) — read it from the header it set
//    instead of re-querying. Re-checked for status === "active" here too,
//    so a stale/malformed header just falls through to a real DB fetch
//    rather than being trusted blindly.
// Accounts created before the signup country existed fall back to their mobile prefix.
const withCountry = (p: Profile): Profile => (p.country ? p : { ...p, country: inferCountryFromMobile(p.mobile) });

export const fetchCurrentProfile = cache(async (): Promise<Profile | null> => {
  const headerList = await headers();
  const fromMiddleware = headerList.get(PROFILE_HEADER);
  if (fromMiddleware) {
    try {
      const parsed = JSON.parse(fromMiddleware) as Profile;
      if (parsed.status === "active") return withCountry(parsed);
    } catch {
      // Malformed — fall through to a real fetch below.
    }
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const { data: profile } = await supabase.from("profiles").select("*").eq("id", user.id).single<Profile>();
  return profile ? withCountry(profile) : null;
});

// Defense-in-depth: middleware already gates routes by role, but every
// role-specific page re-checks server-side before rendering anything, and
// Postgres RLS gates the data itself — so a bypass at any one layer still
// can't expose another role's dashboard or data.
export async function requireRole(role: AccountType): Promise<Profile> {
  const profile = await fetchCurrentProfile();

  if (!profile) redirect("/login");
  if (profile.status === "pending_verification") redirect("/verify-otp");
  // A brand waiting for approval still opens its portal (the proxy limits it to /brand/verification).
  const pendingBrand = profile.status === "pending_approval" && role === "brand" && profile.account_type === "brand";
  if (profile.status === "pending_approval" && !pendingBrand) redirect("/pending-approval");
  if (profile.status !== "active" && !pendingBrand) redirect("/account-status");
  if (profile.account_type !== role) redirect(dashboardPathFor(profile.account_type));

  return profile;
}

// For pages nested under a layout that already called requireRole() —
// avoids re-running the full redirect chain on every page in a role's
// section. Shares the same cached fetch as requireRole() within a request.
export async function getCurrentProfile(): Promise<Profile> {
  const profile = await fetchCurrentProfile();
  if (!profile) redirect("/login");
  return profile;
}
