import { randomBytes } from "crypto";
import { NextResponse } from "next/server";
import { META_STATE_COOKIE } from "@/lib/meta-oauth";
import { createClient } from "@/lib/supabase/server";
import { getExternalOrigin } from "@/lib/external-origin";

// Kicks off the Facebook Login dialog so a creator can connect the Instagram
// Business account linked to one of their Facebook Pages. Meta app is in
// Development mode, so this only works for accounts added as Admins/Testers
// in the Meta App Dashboard until App Review passes.
export async function GET(request: Request) {
  const appUrl = getExternalOrigin(request);
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.redirect(`${appUrl}/login`);

  const appId = process.env.META_APP_ID;
  const redirectUri = process.env.META_REDIRECT_URI;
  if (!appId || !redirectUri) {
    return NextResponse.redirect(`${appUrl}/creator/social?meta_error=${encodeURIComponent("Meta OAuth is not configured.")}`);
  }

  const scopes = ["instagram_basic", "pages_show_list", "pages_read_engagement", "business_management"].join(",");

  // A random state in an httpOnly cookie ties the callback to this browser.
  const state = randomBytes(16).toString("hex");
  const authUrl = new URL("https://www.facebook.com/v19.0/dialog/oauth");
  authUrl.searchParams.set("client_id", appId);
  authUrl.searchParams.set("redirect_uri", redirectUri);
  authUrl.searchParams.set("scope", scopes);
  authUrl.searchParams.set("state", state);
  authUrl.searchParams.set("response_type", "code");

  const res = NextResponse.redirect(authUrl.toString());
  res.cookies.set(META_STATE_COOKIE, state, { httpOnly: true, secure: appUrl.startsWith("https://"), sameSite: "lax", path: "/api/auth/meta", maxAge: 600 });
  return res;
}
