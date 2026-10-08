import { randomBytes } from "crypto";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getExternalOrigin } from "@/lib/external-origin";
import { SNAP_AUTHORIZE_URL, SNAP_SCOPES, SNAP_STATE_COOKIE } from "@/lib/snapchat";

// Snap Login Kit — the creator logs in with Snapchat to prove the account is
// theirs. Snapchat shares the display name, Bitmoji and a stable account id
// (no follower numbers). A random `state` in an httpOnly cookie ties the
// callback to this browser.
export async function GET(request: Request) {
  const appUrl = getExternalOrigin(request);
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.redirect(`${appUrl}/login`);

  const clientId = process.env.SNAPCHAT_CLIENT_ID;
  const redirectUri = process.env.SNAPCHAT_REDIRECT_URI;
  if (!clientId || !redirectUri) {
    return NextResponse.redirect(`${appUrl}/creator/social?meta_error=${encodeURIComponent("Snapchat login is not configured yet.")}`);
  }

  const state = randomBytes(16).toString("hex");
  const authUrl = new URL(SNAP_AUTHORIZE_URL);
  authUrl.searchParams.set("client_id", clientId);
  authUrl.searchParams.set("redirect_uri", redirectUri);
  authUrl.searchParams.set("response_type", "code");
  authUrl.searchParams.set("scope", SNAP_SCOPES.join(" "));
  authUrl.searchParams.set("state", state);

  const res = NextResponse.redirect(authUrl.toString());
  res.cookies.set(SNAP_STATE_COOKIE, state, {
    httpOnly: true,
    secure: appUrl.startsWith("https://"),
    sameSite: "lax",
    path: "/api/auth/snapchat",
    maxAge: 600,
  });
  return res;
}
