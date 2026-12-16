import { randomBytes } from "crypto";
import { NextResponse } from "next/server";
import { IG_STATE_COOKIE } from "@/lib/meta-oauth";
import { createClient } from "@/lib/supabase/server";
import { getExternalOrigin } from "@/lib/external-origin";

// Instagram API with Instagram Login — the creator logs in directly with
// their Instagram credentials at instagram.com, no linked Facebook Page
// required. Separate credential pair and OAuth domain from the Facebook
// Login flow in ../../meta/*.
export async function GET(request: Request) {
  const appUrl = getExternalOrigin(request);
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.redirect(`${appUrl}/login`);

  const appId = process.env.INSTAGRAM_APP_ID;
  const redirectUri = process.env.INSTAGRAM_REDIRECT_URI;
  if (!appId || !redirectUri) {
    return NextResponse.redirect(`${appUrl}/creator/social?meta_error=${encodeURIComponent("Instagram OAuth is not configured.")}`);
  }

  // Only what we read (profile, followers, recent media). Comment / message
  // permissions need their own App Review and nothing here uses them, so
  // asking for them only adds ways for the login to be refused.
  const scopes = ["instagram_business_basic"].join(",");

  // A random state in an httpOnly cookie ties the callback to this browser.
  const state = randomBytes(16).toString("hex");
  const authUrl = new URL("https://www.instagram.com/oauth/authorize");
  authUrl.searchParams.set("client_id", appId);
  authUrl.searchParams.set("redirect_uri", redirectUri);
  authUrl.searchParams.set("scope", scopes);
  authUrl.searchParams.set("state", state);
  authUrl.searchParams.set("response_type", "code");

  const res = NextResponse.redirect(authUrl.toString());
  res.cookies.set(IG_STATE_COOKIE, state, { httpOnly: true, secure: appUrl.startsWith("https://"), sameSite: "lax", path: "/api/auth/instagram", maxAge: 600 });
  return res;
}
