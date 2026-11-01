import { createHash, randomBytes } from "crypto";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getExternalOrigin } from "@/lib/external-origin";
import { X_AUTHORIZE_URL, X_SCOPES, X_STATE_COOKIE, X_VERIFIER_COOKIE } from "@/lib/x-login";

// Sign in with X — the creator logs in with X to prove the account is theirs
// and share the profile + follower count. A random `state` and a PKCE verifier
// live in httpOnly cookies and tie the callback to this browser.
export async function GET(request: Request) {
  const appUrl = getExternalOrigin(request);
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.redirect(`${appUrl}/login`);

  const clientId = process.env.X_CLIENT_ID;
  const redirectUri = process.env.X_REDIRECT_URI;
  if (!clientId || !redirectUri) {
    return NextResponse.redirect(`${appUrl}/creator/social?meta_error=${encodeURIComponent("X login is not configured yet.")}`);
  }

  const state = randomBytes(16).toString("hex");
  const verifier = randomBytes(32).toString("base64url");
  const challenge = createHash("sha256").update(verifier).digest("base64url");

  const authUrl = new URL(X_AUTHORIZE_URL);
  authUrl.searchParams.set("response_type", "code");
  authUrl.searchParams.set("client_id", clientId);
  authUrl.searchParams.set("redirect_uri", redirectUri);
  authUrl.searchParams.set("scope", X_SCOPES.join(" "));
  authUrl.searchParams.set("state", state);
  authUrl.searchParams.set("code_challenge", challenge);
  authUrl.searchParams.set("code_challenge_method", "S256");

  const res = NextResponse.redirect(authUrl.toString());
  const cookie = { httpOnly: true, secure: appUrl.startsWith("https://"), sameSite: "lax" as const, path: "/api/auth/x", maxAge: 600 };
  res.cookies.set(X_STATE_COOKIE, state, cookie);
  res.cookies.set(X_VERIFIER_COOKIE, verifier, cookie);
  return res;
}
