import { randomBytes } from "crypto";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getExternalOrigin } from "@/lib/external-origin";
import { TIKTOK_AUTHORIZE_URL, TIKTOK_SCOPES, TIKTOK_STATE_COOKIE } from "@/lib/tiktok";

// TikTok Login Kit — the creator logs in with TikTok to prove the account is
// theirs and share the profile + follower count. A random `state` in an
// httpOnly cookie ties the callback to this browser.
export async function GET(request: Request) {
  const appUrl = getExternalOrigin(request);
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.redirect(`${appUrl}/login`);

  const clientKey = process.env.TIKTOK_CLIENT_KEY;
  const redirectUri = process.env.TIKTOK_REDIRECT_URI;
  if (!clientKey || !redirectUri) {
    return NextResponse.redirect(`${appUrl}/creator/social?meta_error=${encodeURIComponent("TikTok login is not configured yet.")}`);
  }

  const state = randomBytes(16).toString("hex");
  const authUrl = new URL(TIKTOK_AUTHORIZE_URL);
  authUrl.searchParams.set("client_key", clientKey);
  authUrl.searchParams.set("redirect_uri", redirectUri);
  authUrl.searchParams.set("response_type", "code");
  authUrl.searchParams.set("scope", TIKTOK_SCOPES.join(","));
  authUrl.searchParams.set("state", state);

  const res = NextResponse.redirect(authUrl.toString());
  res.cookies.set(TIKTOK_STATE_COOKIE, state, {
    httpOnly: true,
    secure: appUrl.startsWith("https://"),
    sameSite: "lax",
    path: "/api/auth/tiktok",
    maxAge: 600,
  });
  return res;
}
