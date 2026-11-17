import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getPlatformSettings } from "@/lib/platform-settings";
import { REF_COOKIE, findCreatorByCode, referRunning } from "@/lib/creator-refer";

// A creator's Refer & Earn link: /r/<code>. Counts the click, remembers the
// code on this device (so a sign-up later is credited to the creator) and
// sends the visitor to the landing page the admin set, with ?by=<code>.
export async function GET(req: NextRequest, { params }: { params: Promise<{ code: string }> }) {
  const { code: raw } = await params;
  const code = decodeURIComponent(raw).toUpperCase().replace(/[^A-Z0-9-]/g, "").slice(0, 20);
  const r = (await getPlatformSettings()).creator_refer;
  const creator = code ? await findCreatorByCode(code) : null;
  const signup = new URL("/register", req.url);
  let target: URL = signup;
  if (r.url) {
    try {
      target = new URL(r.url);
    } catch {
      target = signup;
    }
  }
  if (creator && referRunning(r)) {
    target.searchParams.set("by", code);
    // Bots and link previews (WhatsApp, Slack…) don't count as people opening the link.
    const ua = req.headers.get("user-agent") ?? "";
    if (!/bot|crawler|spider|preview|facebookexternalhit|whatsapp|slackbot|telegram|discord/i.test(ua)) {
      await createAdminClient().from("creator_referral_clicks").insert({ referrer_id: creator.id }).then(
        () => undefined,
        () => undefined,
      );
    }
  }
  const res = NextResponse.redirect(target, 302);
  if (creator && referRunning(r)) res.cookies.set(REF_COOKIE, code, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", maxAge: 30 * 86400, path: "/" });
  return res;
}
