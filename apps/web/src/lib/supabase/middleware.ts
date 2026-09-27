import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { adminCanAccess, dashboardPathFor, type AccountType, type Profile } from "@brandgills/shared";

// Header used to hand the profile row middleware already fetched down to the
// Server Component render, so requireRole()/getCurrentProfile() don't redo
// the same auth check + profiles query a second time on every page load.
// Only ever set here (never left as whatever a client sent) and re-verified
// on the read side, so it can't be spoofed.
export const PROFILE_HEADER = "x-bg-profile";

const ROLE_PREFIXES: Record<string, AccountType> = {
  creator: "creator",
  brand: "brand",
  agency: "agency",
  sales: "sales",
  admin: "admin",
};

function roleForPath(pathname: string): AccountType | null {
  const segment = pathname.split("/")[1];
  return ROLE_PREFIXES[segment] ?? null;
}

export async function updateSession(request: NextRequest) {
  let supabaseResponse = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          supabaseResponse = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options),
          );
        },
      },
    },
  );

  const { pathname } = request.nextUrl;
  const requestedRole = roleForPath(pathname);

  // Pure public pages (login, register, forgot-password, ...) never read
  // `user` or `profile` below — skip the auth network round-trip entirely
  // instead of paying for it on every anonymous visit to a public page.
  if (!requestedRole && pathname !== "/") {
    return supabaseResponse;
  }

  // getClaims() verifies the access token's signature locally (the project
  // signs with an asymmetric ES256 key; the public keys are cached across
  // requests) instead of calling the Auth server like getUser() did — that
  // was a ~200ms round-trip on every single page. It still refreshes an
  // expiring session, and falls back to a server check for symmetric keys.
  const { data: claimsData } = await supabase.auth.getClaims();
  const userId = typeof claimsData?.claims?.sub === "string" ? claimsData.claims.sub : null;
  const user = userId ? { id: userId } : null;

  // Not signed in and trying to reach a role-gated route -> bounce to login.
  if (!user && requestedRole) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    return NextResponse.redirect(url);
  }

  let profile: Profile | null = null;

  if (user && (requestedRole || pathname === "/")) {
    // Full row (not just account_type/status) so the fast-path below can
    // hand the whole thing to the Server Component render.
    const { data } = await supabase.from("profiles").select("*").eq("id", user.id).single<Profile>();
    profile = data ?? null;

    if (profile) {
      if (profile.status === "pending_approval" && requestedRole) {
        const url = request.nextUrl.clone();
        url.pathname = "/pending-approval";
        return NextResponse.redirect(url);
      }

      if (
        (profile.status === "suspended" ||
          profile.status === "rejected" ||
          profile.status === "deactivated") &&
        requestedRole
      ) {
        const url = request.nextUrl.clone();
        url.pathname = "/account-status";
        return NextResponse.redirect(url);
      }

      // Cross-role access attempt (e.g. an influencer hitting /brand/*) -> send
      // them back to their own dashboard instead of denying with a blank page.
      if (requestedRole && requestedRole !== profile.account_type) {
        const url = request.nextUrl.clone();
        url.pathname = dashboardPathFor(profile.account_type);
        return NextResponse.redirect(url);
      }

      // Admin team roles (migration 0048): a limited admin only opens their own sections.
      if (requestedRole === "admin" && profile.account_type === "admin" && !adminCanAccess(profile.admin_role, pathname)) {
        const url = request.nextUrl.clone();
        url.pathname = "/admin/dashboard";
        url.search = "?denied=1";
        return NextResponse.redirect(url);
      }

      if (pathname === "/" && profile.status === "active") {
        const url = request.nextUrl.clone();
        url.pathname = dashboardPathFor(profile.account_type);
        return NextResponse.redirect(url);
      }
    }
  }

  // Only reachable once none of the redirects above fired, i.e. an active
  // profile whose role matches the route (or no role-gated route at all).
  // Re-verified again on the read side (requireRole/getCurrentProfile), so
  // this is a performance fast-path, not a trust boundary by itself.
  if (profile && profile.status === "active") {
    const headers = new Headers(request.headers);
    headers.set(PROFILE_HEADER, JSON.stringify(profile));
    const augmented = NextResponse.next({ request: { headers } });
    supabaseResponse.cookies.getAll().forEach((cookie) => augmented.cookies.set(cookie));
    supabaseResponse = augmented;
  }

  return supabaseResponse;
}
