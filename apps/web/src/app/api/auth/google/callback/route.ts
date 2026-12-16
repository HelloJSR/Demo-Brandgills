import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getExternalOrigin } from "@/lib/external-origin";
import { recordSignIn } from "@/lib/login-alert";

// Google sends the visitor back here. An existing BrandGills account with the
// same e-mail gets Google added as a way in and is signed in. Supabase creates a
// brand-new user for an e-mail it has never seen — that one is removed again at
// once, because accounts are only made through Request an Account.
export async function GET(request: Request) {
  const url = new URL(request.url);
  const appUrl = getExternalOrigin(request);
  const back = (code: string) => NextResponse.redirect(`${appUrl}/login?google=${code}`);

  const oauthError = url.searchParams.get("error_description") || url.searchParams.get("error");
  if (oauthError) return back(/denied|cancel/i.test(oauthError) ? "cancelled" : "failed");
  const code = url.searchParams.get("code");
  if (!code) return back("failed");

  const supabase = await createClient();
  const { data, error } = await supabase.auth.exchangeCodeForSession(code);
  const user = data?.user;
  if (error || !user) return back("failed");

  // Only a Google identity, made a moment ago = nobody had this e-mail before.
  const providers = (user.identities ?? []).map((i) => i.provider);
  const madeNow = Date.now() - new Date(user.created_at).getTime() < 5 * 60_000;
  if (madeNow && providers.length > 0 && providers.every((p) => p === "google")) {
    await supabase.auth.signOut();
    try {
      await createAdminClient().auth.admin.deleteUser(user.id);
    } catch {
      // Already signed out; a stray empty user can't do anything and an admin can remove it.
    }
    return back("no-account");
  }

  await recordSignIn(user.id, request.headers.get("user-agent"), request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null);
  return NextResponse.redirect(`${appUrl}/`);
}
