import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getExternalOrigin } from "@/lib/external-origin";
import { googleLoginEnabled } from "@/lib/google-login";

// "Continue with Google": sends the visitor to Google's account picker. Supabase
// keeps the PKCE verifier in a cookie, and Google sends them back to ./callback.
export async function GET(request: Request) {
  const appUrl = getExternalOrigin(request);
  if (!(await googleLoginEnabled())) return NextResponse.redirect(`${appUrl}/login?google=off`);

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: {
      redirectTo: `${appUrl}/api/auth/google/callback`,
      skipBrowserRedirect: true,
      // Always show the account picker, so someone with two Gmail accounts can choose.
      queryParams: { prompt: "select_account" },
    },
  });
  if (error || !data?.url) return NextResponse.redirect(`${appUrl}/login?google=failed`);
  return NextResponse.redirect(data.url);
}
