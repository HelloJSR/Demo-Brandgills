import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { adminCanAccess, businessTypeOf, dashboardPathFor, workspaceRoleAtLeast, type AccountType, type Profile, type WorkspaceRole } from "@brandgills/shared";
import { toAgencyPath, toBrandPath } from "@/lib/portal-path";
import { hiddenAiMarketingRedirect } from "@/lib/ai-marketing";
import { BRAND_MEMBERSHIP_PATH, CREATOR_MEMBERSHIP_PATH, brandNeedsMembership, creatorNeedsMembership, isBrandGeneralPath, isCreatorGeneralPath } from "@/lib/brand-membership";
import { FIRST_LOGIN_PATH, mustChangePassword } from "@/lib/first-login";
import { BRAND_VERIFICATION_PATH, creatorGateApplies, isBrandGateAllowedPath, isGateAllowedPath, VERIFICATION_PATH } from "@/lib/creator-gate";

// Header used to hand the profile row middleware already fetched down to the
// Server Component render, so requireRole()/getCurrentProfile() don't redo
// the same auth check + profiles query a second time on every page load.
// Only ever set here (never left as whatever a client sent) and re-verified
// on the read side, so it can't be spoofed.
export const PROFILE_HEADER = "x-bg-profile";
/** The local AI Studio demo marker (see lib/demo/studio-profile.ts); never trusted from the browser. */
const DEMO_HEADER = "x-bg-demo";

// Brand workspaces (migration 0051). When a team member / agency works in
// another brand's workspace, PROFILE_HEADER carries that workspace's profile
// (so every page and action works on the brand's data, with RLS allowing it
// through workspace_members) and ACTOR_HEADER carries the real person and
// their role. The chosen workspace lives in this cookie.
export const ACTOR_HEADER = "x-bg-actor";
export const WORKSPACE_COOKIE = "bg_ws";
// Set (to "agency") when the page is the Brand Portal served at an /agency/… URL.
export const PORTAL_BASE_HEADER = "x-bg-base";

export interface WorkspaceActor {
  id: string;
  name: string;
  role: WorkspaceRole;
}

// Pages a member needs at least this role for (the workspace owner always passes).
const MEMBER_PATH_MIN: [string, WorkspaceRole][] = [
  ["/brand/team", "admin"],
  ["/brand/wallet", "admin"],
  ["/brand/credits", "admin"],
  ["/brand/payments", "admin"],
  ["/brand/profile/edit", "admin"],
  ["/brand/clients", "owner"],
];

/** Request headers to forward, minus anything a client might have forged. */
function forwardHeaders(request: NextRequest): Headers {
  const h = new Headers(request.headers);
  h.delete(PROFILE_HEADER);
  h.delete(ACTOR_HEADER);
  h.delete(PORTAL_BASE_HEADER);
  h.delete(DEMO_HEADER);
  return h;
}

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
  let supabaseResponse = NextResponse.next({ request: { headers: forwardHeaders(request) } });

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
          supabaseResponse = NextResponse.next({ request: { headers: forwardHeaders(request) } });
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options),
          );
        },
      },
    },
  );

  // The URL as typed; `pathname` becomes the Brand Portal route for an agency's /agency/… URL.
  const publicPath = request.nextUrl.pathname;
  let pathname = publicPath;
  let requestedRole = roleForPath(pathname);
  // Agency Portal: agencies are brand accounts (business_type "agency") that use the
  // Brand Portal's pages at /agency/… URLs — rewritten here, redirects mapped back.
  let agencyAccount = false;
  let rewriteTo: string | null = null;
  const out = (path: string) => (agencyAccount ? toAgencyPath(path) : path);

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

  // Signed in with a one-time password (a sales agent added by their sponsor):
  // nothing opens until they set their own password.
  if (user && mustChangePassword(claimsData?.claims?.app_metadata)) {
    const url = request.nextUrl.clone();
    url.pathname = FIRST_LOGIN_PATH;
    url.search = "";
    const redirect = NextResponse.redirect(url);
    supabaseResponse.cookies.getAll().forEach((cookie) => redirect.cookies.set(cookie));
    return redirect;
  }

  let profile: Profile | null = null;
  let actor: WorkspaceActor | null = null;

  if (user && (requestedRole || pathname === "/")) {
    // Full row (not just account_type/status) so the fast-path below can
    // hand the whole thing to the Server Component render.
    const { data } = await supabase.from("profiles").select("*").eq("id", user.id).single<Profile>();
    profile = data ?? null;

    if (profile) {
      agencyAccount = profile.account_type === "brand" && businessTypeOf(profile.metadata) === "agency";
      if (agencyAccount && requestedRole === "agency") {
        pathname = toBrandPath(publicPath);
        requestedRole = "brand";
        rewriteTo = pathname;
      } else if (agencyAccount && requestedRole === "brand" && (request.method === "GET" || request.method === "HEAD")) {
        // An old /brand/… link: show it at the agency address.
        const url = request.nextUrl.clone();
        url.pathname = toAgencyPath(publicPath);
        return NextResponse.redirect(url);
      }

      // AI Marketing isn't open yet: its pages lead to the one Launching soon page.
      const soonPath = hiddenAiMarketingRedirect(pathname);
      if (soonPath) {
        const url = request.nextUrl.clone();
        url.pathname = out(soonPath);
        url.search = "";
        return NextResponse.redirect(url);
      }

      if (profile.status === "pending_approval" && requestedRole) {
        if (profile.account_type === "brand" && requestedRole === "brand") {
          // A brand waiting for approval works inside its own portal, but only
          // the Verification section opens (the sidebar shows a popup for the rest).
          if (!isBrandGateAllowedPath(pathname)) {
            const url = request.nextUrl.clone();
            url.pathname = out(BRAND_VERIFICATION_PATH);
            url.search = "";
            return NextResponse.redirect(url);
          }
        } else {
          const url = request.nextUrl.clone();
          url.pathname = "/pending-approval";
          return NextResponse.redirect(url);
        }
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
        url.pathname = out(dashboardPathFor(profile.account_type));
        return NextResponse.redirect(url);
      }

      // New creators: only the Verification section opens until their documents
      // are submitted and approved (the sidebar shows a popup for the rest).
      if (
        requestedRole === "creator" &&
        profile.account_type === "creator" &&
        profile.status === "active" &&
        !isGateAllowedPath(pathname) &&
        creatorGateApplies(profile.created_at)
      ) {
        const { data: cp } = await supabase.from("creator_profiles").select("verification_status").eq("profile_id", profile.id).maybeSingle<{ verification_status: string }>();
        if (cp?.verification_status !== "verified") {
          const url = request.nextUrl.clone();
          url.pathname = VERIFICATION_PATH;
          url.search = "";
          return NextResponse.redirect(url);
        }
      }

      // Admin team roles (migration 0048): a limited admin only opens their own sections.
      if (requestedRole === "admin" && profile.account_type === "admin" && !adminCanAccess(profile.admin_role, pathname)) {
        const url = request.nextUrl.clone();
        url.pathname = "/admin/dashboard";
        url.search = "?denied=1";
        return NextResponse.redirect(url);
      }

      // Brand workspaces: switch to the chosen workspace when this person is
      // an active member of it (team-only accounts always work in one).
      if (requestedRole === "brand" && profile.account_type === "brand" && profile.status === "active") {
        const wanted = request.cookies.get(WORKSPACE_COOKIE)?.value;
        const teamOnly = (profile.metadata as Record<string, unknown> | null)?.team_member_only === true;
        if ((wanted && wanted !== profile.id) || teamOnly) {
          const { data: rows } = await supabase.from("workspace_members").select("workspace_id, role").eq("member_id", profile.id).eq("status", "active");
          const memberships = (rows ?? []) as { workspace_id: string; role: WorkspaceRole }[];
          const chosen = memberships.find((m) => m.workspace_id === wanted) ?? (teamOnly ? memberships[0] : undefined);
          if (chosen) {
            const { data: ws } = await supabase.from("profiles").select("*").eq("id", chosen.workspace_id).maybeSingle<Profile>();
            if (ws && ws.account_type === "brand" && ws.status === "active") {
              actor = { id: profile.id, name: profile.full_name || profile.business_name || profile.username || "Team member", role: chosen.role };
              profile = ws;
            }
          }
        }

        if (actor) {
          // Viewers are read-only: no server actions at all (RLS also blocks their writes).
          if (actor.role === "viewer" && request.method === "POST" && request.headers.has("next-action")) {
            return new NextResponse("Your role in this workspace is view-only.", { status: 403 });
          }
          const rule = MEMBER_PATH_MIN.find(([p]) => pathname === p || pathname.startsWith(`${p}/`));
          if (rule && !workspaceRoleAtLeast(actor.role, rule[1])) {
            const url = request.nextUrl.clone();
            url.pathname = out("/brand/dashboard");
            url.search = "?denied=1";
            return NextResponse.redirect(url);
          }
        }
      }

      // A brand with no membership plan only opens the general sections (the sidebar shows a popup for the rest).
      if (requestedRole === "brand" && profile.account_type === "brand" && profile.status === "active" && brandNeedsMembership(profile) && !isBrandGeneralPath(pathname)) {
        const url = request.nextUrl.clone();
        url.pathname = out(BRAND_MEMBERSHIP_PATH);
        url.search = "";
        return NextResponse.redirect(url);
      }

      // Same for a creator: only the general sections open until a plan is bought.
      if (requestedRole === "creator" && profile.account_type === "creator" && profile.status === "active" && creatorNeedsMembership(profile) && !isCreatorGeneralPath(pathname)) {
        const url = request.nextUrl.clone();
        url.pathname = CREATOR_MEMBERSHIP_PATH;
        url.search = "";
        return NextResponse.redirect(url);
      }

      if (pathname === "/" && profile.status === "active") {
        const url = request.nextUrl.clone();
        url.pathname = out(dashboardPathFor(profile.account_type));
        return NextResponse.redirect(url);
      }
    }
  }

  // Only reachable once none of the redirects above fired, i.e. an active
  // profile whose role matches the route (or no role-gated route at all).
  // Re-verified again on the read side (requireRole/getCurrentProfile), so
  // this is a performance fast-path, not a trust boundary by itself.
  if (profile && profile.status === "active") {
    const headers = forwardHeaders(request);
    headers.set(PROFILE_HEADER, JSON.stringify(profile));
    if (actor) headers.set(ACTOR_HEADER, encodeURIComponent(JSON.stringify(actor)));
    if (rewriteTo) headers.set(PORTAL_BASE_HEADER, "agency");
    const augmented = rewriteTo
      ? NextResponse.rewrite(new URL(`${rewriteTo}${request.nextUrl.search}`, request.url), { request: { headers } })
      : NextResponse.next({ request: { headers } });
    supabaseResponse.cookies.getAll().forEach((cookie) => augmented.cookies.set(cookie));
    supabaseResponse = augmented;
  } else if (rewriteTo) {
    // e.g. an agency still waiting for approval, on its Verification page.
    const headers = forwardHeaders(request);
    headers.set(PORTAL_BASE_HEADER, "agency");
    const rewritten = NextResponse.rewrite(new URL(`${rewriteTo}${request.nextUrl.search}`, request.url), { request: { headers } });
    supabaseResponse.cookies.getAll().forEach((cookie) => rewritten.cookies.set(cookie));
    supabaseResponse = rewritten;
  }

  return supabaseResponse;
}
