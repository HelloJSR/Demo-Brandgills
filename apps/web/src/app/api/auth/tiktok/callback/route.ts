import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getExternalOrigin } from "@/lib/external-origin";
import { ALREADY_LINKED_MESSAGE, findPlatformAccountOwner, isUniqueViolation } from "@/lib/identity";
import { TIKTOK_STATE_COOKIE, TIKTOK_TOKEN_URL, TIKTOK_USER_URL } from "@/lib/tiktok";

// TikTok sends the creator back here after "Authorize". Checks the state cookie,
// swaps the code for a token, reads the profile + follower count and saves the
// TikTok account as a verified owner. Engagement needs the video.list scope, so
// whatever the creator already entered is kept.

function friendlyError(raw: string): string {
  const m = raw.toLowerCase();
  if (m.includes("access_denied") || m.includes("denied") || m.includes("cancel")) return "TikTok connection was cancelled. Click “Verify & connect TikTok” again and tap Authorize.";
  if (m.includes("redirect")) return "TikTok rejected the return address (redirect URI). The admin needs the same URL in the TikTok developer app and in TIKTOK_REDIRECT_URI.";
  if (m.includes("client_key") || m.includes("client_secret") || m.includes("invalid_client")) return "TikTok client key / secret is wrong. The admin needs to check TIKTOK_CLIENT_KEY and TIKTOK_CLIENT_SECRET.";
  if (m.includes("scope")) return "TikTok refused the requested permissions. The admin needs to add Login Kit with the user.info.basic, user.info.profile and user.info.stats scopes to the TikTok app.";
  if (m.includes("invalid_grant") || m.includes("expired") || m.includes("code")) return "That TikTok login link expired. Please click “Verify & connect TikTok” again.";
  if (m.includes("sandbox") || m.includes("target user") || m.includes("not authorized") || m.includes("unauthorized")) return "This TikTok account isn't allowed yet: the BrandGills TikTok app is in testing, so only accounts added as target users can connect. Ask the admin to add you.";
  return raw;
}

export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const appUrl = getExternalOrigin(request);
  const back = (key: "meta_error" | "meta_success", msg: string) => {
    const res = NextResponse.redirect(`${appUrl}/creator/social?${key}=${encodeURIComponent(msg)}`);
    res.cookies.set(TIKTOK_STATE_COOKIE, "", { path: "/api/auth/tiktok", maxAge: 0 });
    return res;
  };

  const oauthError = url.searchParams.get("error_description") || url.searchParams.get("error");
  if (oauthError) return back("meta_error", friendlyError(oauthError));

  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const expected = request.cookies.get(TIKTOK_STATE_COOKIE)?.value;
  if (!code) return back("meta_error", "Missing authorization code.");
  if (!state || !expected || state !== expected) return back("meta_error", "That TikTok login didn't start from this browser. Please try again.");

  const clientKey = process.env.TIKTOK_CLIENT_KEY;
  const clientSecret = process.env.TIKTOK_CLIENT_SECRET;
  const redirectUri = process.env.TIKTOK_REDIRECT_URI;
  if (!clientKey || !clientSecret || !redirectUri) return back("meta_error", "TikTok login is not configured yet.");

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.redirect(`${appUrl}/login`);

  try {
    // 1. Code → access token.
    const tokenRes = await fetch(TIKTOK_TOKEN_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ client_key: clientKey, client_secret: clientSecret, code, grant_type: "authorization_code", redirect_uri: redirectUri }),
    });
    const tokenData = (await tokenRes.json().catch(() => ({}))) as { access_token?: string; open_id?: string; expires_in?: number; error?: string; error_description?: string };
    if (!tokenRes.ok || !tokenData.access_token) throw new Error(tokenData.error_description || tokenData.error || "TikTok token exchange failed.");

    // 2. Who logged in + their numbers.
    const meRes = await fetch(TIKTOK_USER_URL, { headers: { Authorization: `Bearer ${tokenData.access_token}` } });
    const meData = (await meRes.json().catch(() => ({}))) as {
      data?: { user?: { open_id?: string; display_name?: string; username?: string; follower_count?: number } };
      error?: { code?: string; message?: string };
    };
    const me = meData.data?.user;
    const openId = me?.open_id || tokenData.open_id;
    if (!meRes.ok || !openId) throw new Error(meData.error?.message || "Could not read your TikTok profile.");
    const name = (me?.username || me?.display_name || "TikTok").trim().slice(0, 60);
    const handle = me?.username ? `@${me.username}` : name;
    const followers = Number(me?.follower_count ?? 0);

    // 3. One TikTok account, one BrandGills account.
    if (await findPlatformAccountOwner("TikTok", openId, user.id)) throw new Error(ALREADY_LINKED_MESSAGE);

    // Keep the engagement the creator already entered (needs video.list to compute).
    const { data: existing } = await supabase.from("social_accounts").select("engagement").eq("creator_id", user.id).eq("platform", "TikTok").maybeSingle();
    const engagement = Number(existing?.engagement ?? 0);
    const expiresAt = tokenData.expires_in ? new Date(Date.now() + tokenData.expires_in * 1000).toISOString() : null;

    const { error } = await supabase.from("social_accounts").upsert(
      {
        creator_id: user.id,
        platform: "TikTok",
        handle,
        followers,
        engagement,
        connected: true,
        ownership_verified: true,
        platform_account_id: openId,
        access_token: tokenData.access_token,
        token_expires_at: expiresAt,
        last_synced_at: new Date().toISOString(),
      },
      { onConflict: "creator_id,platform" },
    );
    if (error) throw new Error(isUniqueViolation(error) ? ALREADY_LINKED_MESSAGE : error.message);

    await supabase.from("social_engagement_snapshots").insert({ creator_id: user.id, platform: "TikTok", followers, engagement });

    return back("meta_success", `${handle} connected — ${followers.toLocaleString("en-IN")} followers.`);
  } catch (err) {
    return back("meta_error", friendlyError(err instanceof Error ? err.message : "Something went wrong connecting TikTok."));
  }
}
