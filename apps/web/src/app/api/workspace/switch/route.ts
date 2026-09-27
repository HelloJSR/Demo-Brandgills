import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { WORKSPACE_COOKIE } from "@/lib/supabase/middleware";
import { listWorkspaces } from "@/lib/workspace";

// Switch the brand workspace you're working in (own brand, a team workspace
// or an agency client brand). A plain GET route rather than a server action
// so view-only members can switch too (their server actions are blocked).
export async function GET(request: NextRequest) {
  const to = request.nextUrl.searchParams.get("to") ?? "";
  const dashboard = new URL("/brand/dashboard", request.url);

  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  const personId = data.user?.id;
  if (!personId) return NextResponse.redirect(new URL("/login", request.url));

  const options = await listWorkspaces(personId);
  const res = NextResponse.redirect(dashboard);
  if (!options.some((o) => o.id === to)) return res;
  if (to === personId) res.cookies.delete(WORKSPACE_COOKIE);
  else res.cookies.set(WORKSPACE_COOKIE, to, { httpOnly: true, sameSite: "lax", path: "/", secure: process.env.NODE_ENV === "production", maxAge: 60 * 60 * 24 * 365 });
  return res;
}
