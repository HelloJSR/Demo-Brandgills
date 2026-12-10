import { NextResponse, type NextRequest } from "next/server";
import { cookies } from "next/headers";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { createAdminClient } from "@/lib/supabase/admin";
import { exchangeCode } from "@/lib/google-reviews/google";
import { syncBrand } from "@/lib/google-reviews/engine";
import { GR_BASE } from "@/lib/google-reviews/types";
import { siteUrl } from "@/lib/email-template";

// Google sends the brand back here after sign-in: check the state, save the
// tokens, record the connection and bring in the reviews straight away.
export async function GET(req: NextRequest) {
  const back = (q: string) => NextResponse.redirect(`${siteUrl()}${GR_BASE}/locations?google=${q}`);
  const jar = await cookies();
  const saved = jar.get("gr_oauth_state")?.value ?? "";
  jar.delete({ name: "gr_oauth_state", path: "/api/google-reviews" });
  const [state, brandId] = saved.split(".");
  const code = req.nextUrl.searchParams.get("code");
  if (req.nextUrl.searchParams.get("error")) return back("cancelled");
  if (!code || !state || state !== req.nextUrl.searchParams.get("state")) return back("failed");
  const profile = await getCurrentProfile();
  if (profile.id !== brandId) return back("failed");
  const r = await exchangeCode(profile.id, code);
  if ("error" in r) return back("failed");
  await createAdminClient()
    .from("gr_connections")
    .upsert({ brand_id: profile.id, google_email: r.email, status: "connected", connected_at: new Date().toISOString(), last_error: null }, { onConflict: "brand_id" });
  await syncBrand(profile.id, profile.business_name || profile.full_name || "our business");
  return back("connected");
}
