// "Continue with Google" on the login page. An existing account is signed in
// straight away; someone new fills in /complete-account (account type, mobile,
// country, terms…) before their account is made. Shared by
// app/api/auth/google/*, app/(auth)/login and app/(auth)/complete-account.

/** What the login page shows for each ?google= code the routes send back. */
export const GOOGLE_LOGIN_NOTICES: Record<string, string> = {
  off: "Google sign-in isn't switched on yet. Please sign in with your email and password, or with OTP.",
  "no-account": "No BrandGills account uses this Google email. Request an account first, or sign in with the email you registered with.",
  cancelled: "Google sign-in was cancelled. Try again, or sign in with your email and password.",
  created: "Your account is ready. Press Continue with Google once more to sign in.",
  expired: "Your Google sign-in timed out before the form was sent. Please continue with Google again.",
  failed: "Google sign-in didn't work this time. Please try again, or sign in with your email and password.",
};

/** httpOnly cookie holding `state.nonce` between /api/auth/google and its callback. */
export const GOOGLE_STATE_COOKIE = "bg_google_oauth";
export const GOOGLE_STATE_PATH = "/api/auth/google";

/**
 * Our own Google OAuth client (the same one entered in Supabase → Providers → Google).
 * When it's set, Google returns to app.brandgills.ai and its account picker says
 * "continue to brandgills.ai" instead of the Supabase project address; the ID
 * token is then handed to Supabase. Without it, the Supabase-hosted flow is used.
 */
export function googleOAuthClient(): { id: string; secret: string } | null {
  const id = process.env.GOOGLE_LOGIN_CLIENT_ID?.trim();
  const secret = process.env.GOOGLE_LOGIN_CLIENT_SECRET?.trim();
  return id && secret ? { id, secret } : null;
}

/** Is the Google provider switched on in Supabase (Authentication → Sign In / Providers)? */
export async function googleLoginEnabled(): Promise<boolean> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return false;
  try {
    const res = await fetch(`${url}/auth/v1/settings`, { headers: { apikey: key }, cache: "no-store" });
    if (!res.ok) return false;
    const settings = (await res.json()) as { external?: Record<string, boolean> };
    return settings.external?.google === true;
  } catch {
    return false;
  }
}
