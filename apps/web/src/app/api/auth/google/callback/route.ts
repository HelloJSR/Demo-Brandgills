import { NextResponse, type NextRequest } from "next/server";
import type { User } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getExternalOrigin } from "@/lib/external-origin";
import { recordSignIn } from "@/lib/login-alert";
import { GOOGLE_STATE_COOKIE, GOOGLE_STATE_PATH, googleOAuthClient } from "@/lib/google-login";
import { GOOGLE_SIGNUP_COOKIE, GOOGLE_SIGNUP_MAX_AGE, sealGoogleSignup } from "@/lib/google-signup";

// Google sends the visitor back here. An existing BrandGills account with the
// same e-mail gets Google added as a way in and is signed in. For an e-mail it
// has never seen, Supabase creates a bare user — that one is removed again at
// once and the person goes to /complete-account, where the form (account type,
// mobile, country, terms…) creates the real account.
export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const appUrl = getExternalOrigin(request);
  // The state cookie is single-use: every answer from here clears it.
  const done = (res: NextResponse) => {
    res.cookies.set(GOOGLE_STATE_COOKIE, "", { path: GOOGLE_STATE_PATH, maxAge: 0 });
    return res;
  };
  const back = (code: string) => done(NextResponse.redirect(`${appUrl}/login?google=${code}`));

  const oauthError = url.searchParams.get("error_description") || url.searchParams.get("error");
  if (oauthError) return back(/denied|cancel/i.test(oauthError) ? "cancelled" : "failed");
  const code = url.searchParams.get("code");
  if (!code) return back("failed");

  const supabase = await createClient();
  const state = url.searchParams.get("state");
  const client = googleOAuthClient();
  let user: User | null = null;

  if (state) {
    // Our own Google client (see ../route.ts): check the state, swap the code for
    // Google's ID token, then sign in to Supabase with that token.
    const [savedState, nonce] = (request.cookies.get(GOOGLE_STATE_COOKIE)?.value ?? "").split(".");
    if (!client || !savedState || !nonce || savedState !== state) return back("failed");

    let idToken: string | undefined;
    try {
      const res = await fetch("https://oauth2.googleapis.com/token", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          code,
          client_id: client.id,
          client_secret: client.secret,
          redirect_uri: `${appUrl}/api/auth/google/callback`,
          grant_type: "authorization_code",
        }),
        cache: "no-store",
      });
      idToken = res.ok ? ((await res.json()) as { id_token?: string }).id_token : undefined;
    } catch {
      idToken = undefined;
    }
    if (!idToken) return back("failed");

    const { data, error } = await supabase.auth.signInWithIdToken({ provider: "google", token: idToken, nonce });
    if (error) return back("failed");
    user = data.user;
  } else {
    // Supabase-hosted flow (no client of our own configured).
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) return back("failed");
    user = data.user;
  }
  if (!user) return back("failed");

  // Only a Google identity, made a moment ago = nobody had this e-mail before.
  const providers = (user.identities ?? []).map((i) => i.provider);
  const madeNow = Date.now() - new Date(user.created_at).getTime() < 5 * 60_000;
  if (madeNow && providers.length > 0 && providers.every((p) => p === "google")) {
    // Remember who Google says they are, then remove the bare user Supabase just
    // made: the real account is created by /complete-account once the form is sent.
    const meta = (user.user_metadata ?? {}) as Record<string, unknown>;
    const text = (v: unknown) => (typeof v === "string" ? v.trim() : "");
    const email = (user.email ?? text(meta.email)).toLowerCase();
    await supabase.auth.signOut();
    try {
      await createAdminClient().auth.admin.deleteUser(user.id);
    } catch {
      // Already signed out; a stray empty user can't do anything and an admin can remove it.
    }
    if (!email) return back("failed");
    const res = done(NextResponse.redirect(`${appUrl}/complete-account`));
    res.cookies.set(GOOGLE_SIGNUP_COOKIE, sealGoogleSignup({ email, name: text(meta.full_name) || text(meta.name), picture: text(meta.avatar_url) || text(meta.picture) || null }), {
      httpOnly: true,
      secure: appUrl.startsWith("https://"),
      sameSite: "lax",
      path: "/",
      maxAge: GOOGLE_SIGNUP_MAX_AGE,
    });
    return res;
  }

  await recordSignIn(user.id, request.headers.get("user-agent"), request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null);
  return done(NextResponse.redirect(`${appUrl}/`));
}
