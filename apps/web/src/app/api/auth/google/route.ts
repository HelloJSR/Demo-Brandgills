import { createHash, randomBytes } from "crypto";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getExternalOrigin } from "@/lib/external-origin";
import { GOOGLE_STATE_COOKIE, GOOGLE_STATE_PATH, googleLoginEnabled, googleOAuthClient } from "@/lib/google-login";

// "Continue with Google": sends the visitor to Google's account picker, and
// Google sends them back to ./callback.
export async function GET(request: Request) {
  const appUrl = getExternalOrigin(request);
  if (!(await googleLoginEnabled())) return NextResponse.redirect(`${appUrl}/login?google=off`);

  const client = googleOAuthClient();
  if (client) {
    // Our own client: Google returns straight to this app, so its screen names
    // brandgills.ai. A random state ties the callback to this browser; Google puts
    // the nonce's hash into the ID token and Supabase checks it against the raw one.
    const state = randomBytes(16).toString("hex");
    const nonce = randomBytes(16).toString("hex");
    const auth = new URL("https://accounts.google.com/o/oauth2/v2/auth");
    auth.searchParams.set("client_id", client.id);
    auth.searchParams.set("redirect_uri", `${appUrl}/api/auth/google/callback`);
    auth.searchParams.set("response_type", "code");
    auth.searchParams.set("scope", "openid email profile");
    auth.searchParams.set("state", state);
    auth.searchParams.set("nonce", createHash("sha256").update(nonce).digest("hex"));
    // Always show the account picker, so someone with two Gmail accounts can choose.
    auth.searchParams.set("prompt", "select_account");

    const res = NextResponse.redirect(auth.toString());
    res.cookies.set(GOOGLE_STATE_COOKIE, `${state}.${nonce}`, { httpOnly: true, secure: appUrl.startsWith("https://"), sameSite: "lax", path: GOOGLE_STATE_PATH, maxAge: 600 });
    return res;
  }

  // No client of our own configured: Supabase runs the Google login (keeps the
  // PKCE verifier in a cookie).
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: {
      redirectTo: `${appUrl}/api/auth/google/callback`,
      skipBrowserRedirect: true,
      queryParams: { prompt: "select_account" },
    },
  });
  if (error || !data?.url) return NextResponse.redirect(`${appUrl}/login?google=failed`);
  return NextResponse.redirect(data.url);
}
