import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { dashboardPathFor, type AccountType, type AccountStatus } from "@brandgills/shared";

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

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { pathname } = request.nextUrl;
  const requestedRole = roleForPath(pathname);

  // Not signed in and trying to reach a role-gated route -> bounce to login.
  if (!user && requestedRole) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    return NextResponse.redirect(url);
  }

  if (user && (requestedRole || pathname === "/")) {
    const { data: profile } = await supabase
      .from("profiles")
      .select("account_type, status")
      .eq("id", user.id)
      .single<{ account_type: AccountType; status: AccountStatus }>();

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

      if (pathname === "/" && profile.status === "active") {
        const url = request.nextUrl.clone();
        url.pathname = dashboardPathFor(profile.account_type);
        return NextResponse.redirect(url);
      }
    }
  }

  return supabaseResponse;
}
