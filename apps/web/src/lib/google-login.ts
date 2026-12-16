// "Continue with Google" on the login page. Google only signs people in to an
// account that already exists — new people still sign up through Request an
// Account (mobile, country, terms and approval). Shared by
// app/api/auth/google/* and app/(auth)/login.

/** What the login page shows for each ?google= code the routes send back. */
export const GOOGLE_LOGIN_NOTICES: Record<string, string> = {
  off: "Google sign-in isn't switched on yet. Please sign in with your email and password, or with OTP.",
  "no-account": "No BrandGills account uses this Google email. Request an account first, or sign in with the email you registered with.",
  cancelled: "Google sign-in was cancelled. Try again, or sign in with your email and password.",
  failed: "Google sign-in didn't work this time. Please try again, or sign in with your email and password.",
};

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
