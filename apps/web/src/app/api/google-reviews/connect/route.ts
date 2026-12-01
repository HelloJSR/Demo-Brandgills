import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { authUrl, googleConfigured } from "@/lib/google-reviews/google";
import { GR_BASE } from "@/lib/google-reviews/types";
import { siteUrl } from "@/lib/email-template";

// Starts "Connect with Google": a random state in a short-lived cookie, then off to Google's sign-in.
export async function GET() {
  const profile = await getCurrentProfile();
  if (profile.account_type !== "brand" && profile.account_type !== "agency") return NextResponse.redirect(`${siteUrl()}/`);
  if (!googleConfigured()) return NextResponse.redirect(`${siteUrl()}${GR_BASE}/locations?google=setup`);
  const state = randomBytes(24).toString("base64url");
  (await cookies()).set("gr_oauth_state", `${state}.${profile.id}`, { httpOnly: true, secure: true, sameSite: "lax", path: "/api/google-reviews", maxAge: 600 });
  return NextResponse.redirect(authUrl(state));
}
