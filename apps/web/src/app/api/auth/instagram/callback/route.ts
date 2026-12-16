import { NextResponse, type NextRequest } from "next/server";
import { IG_STATE_COOKIE } from "@/lib/meta-oauth";
import { createClient } from "@/lib/supabase/server";
import { getExternalOrigin } from "@/lib/external-origin";
import { ALREADY_LINKED_MESSAGE, findPlatformAccountOwner, isUniqueViolation } from "@/lib/identity";

// Instagram's own errors are terse ("Insufficient developer role") — turn the
// common ones into what the creator (or admin) actually has to do.
function friendlyError(raw: string): string {
  const m = raw.toLowerCase();
  if (m.includes("user_denied") || m.includes("user denied") || m.includes("access_denied"))
    return "Instagram connection was cancelled. Click “Verify & connect Instagram” again and tap Allow.";
  if (m.includes("developer role") || m.includes("tester"))
    return "This Instagram account isn't allowed yet: the BrandGills Meta app is in Development mode, so only accounts added as Instagram Testers (and accepted in Instagram → Settings → Apps and websites → Tester invites) can connect. Ask the admin to add you.";
  if (m.includes("redirect_uri") || m.includes("redirect uri"))
    return "Instagram rejected the return address (redirect URI). The admin needs to set the same URL in the Meta app's Instagram login settings and in INSTAGRAM_REDIRECT_URI.";
  if (m.includes("invalid platform app") || m.includes("invalid client_id") || m.includes("client_id"))
    return "Instagram app ID/secret is wrong. The admin needs to use the Instagram app ID and secret (not the Facebook ones) in INSTAGRAM_APP_ID / INSTAGRAM_APP_SECRET.";
  if (m.includes("scope"))
    return "Instagram refused the requested permissions. The admin needs to enable “instagram_business_basic” for the Meta app.";
  if (m.includes("has been used") || m.includes("expired"))
    return "That Instagram login link expired. Please click “Verify & connect Instagram” again.";
  if (m.includes("personal") || m.includes("professional account") || m.includes("not a business"))
    return "Only Instagram Business or Creator accounts can connect. Switch it in Instagram → Settings → Account type and tools, then try again.";
  return raw;
}

export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const appUrl = getExternalOrigin(request);
  const code = url.searchParams.get("code");
  const oauthError = url.searchParams.get("error_description") || url.searchParams.get("error_reason") || url.searchParams.get("error");

  if (oauthError) {
    return NextResponse.redirect(`${appUrl}/creator/social?meta_error=${encodeURIComponent(friendlyError(oauthError))}`);
  }
  const appId = process.env.INSTAGRAM_APP_ID;
  const appSecret = process.env.INSTAGRAM_APP_SECRET;
  const redirectUri = process.env.INSTAGRAM_REDIRECT_URI;
  if (!appId || !appSecret || !redirectUri) {
    return NextResponse.redirect(`${appUrl}/creator/social?meta_error=${encodeURIComponent("Instagram OAuth is not configured.")}`);
  }
  if (!code) {
    return NextResponse.redirect(`${appUrl}/creator/social?meta_error=${encodeURIComponent("Missing authorization code.")}`);
  }

  const state = url.searchParams.get("state");
  const expected = request.cookies.get(IG_STATE_COOKIE)?.value;
  if (!state || !expected || state !== expected) {
    return NextResponse.redirect(`${appUrl}/creator/social?meta_error=${encodeURIComponent("That Instagram login didn't start from this browser. Please try again.")}`);
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.redirect(`${appUrl}/login`);

  try {
    // 1. Exchange the auth code for a short-lived token (POST, form-encoded —
    // Instagram Login's token endpoint, unlike Facebook's, doesn't accept GET).
    const shortLivedRes = await fetch("https://api.instagram.com/oauth/access_token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: appId,
        client_secret: appSecret,
        grant_type: "authorization_code",
        redirect_uri: redirectUri,
        code,
      }),
    });
    const shortLivedData = await shortLivedRes.json();
    if (!shortLivedRes.ok) throw new Error(shortLivedData?.error_message || "Instagram token exchange failed.");
    const shortLivedToken = shortLivedData.access_token as string;

    // 2. Exchange for a long-lived token (~60 days).
    const longLivedRes = await fetch(
      `https://graph.instagram.com/access_token?grant_type=ig_exchange_token&client_secret=${appSecret}&access_token=${shortLivedToken}`,
    );
    const longLivedData = await longLivedRes.json();
    if (!longLivedRes.ok) throw new Error(longLivedData?.error?.message || "Could not get a long-lived Instagram token.");
    const accessToken = longLivedData.access_token as string;
    const expiresIn = longLivedData.expires_in as number | undefined;

    // 3. Profile + follower count.
    const profileRes = await fetch(
      `https://graph.instagram.com/me?fields=user_id,username,account_type,media_count,followers_count&access_token=${accessToken}`,
    );
    const profile = await profileRes.json();
    if (!profileRes.ok) throw new Error(profile?.error?.message || "Could not fetch Instagram profile.");

    const followers = Number(profile.followers_count ?? 0);

    // 4. Engagement from the last 10 posts — best-effort, some fields need
    // additional review-gated permissions so this can legitimately come back empty.
    let engagementPct = 0;
    try {
      const mediaRes = await fetch(`https://graph.instagram.com/me/media?fields=like_count,comments_count&limit=10&access_token=${accessToken}`);
      const mediaData = await mediaRes.json();
      const items = (mediaData.data ?? []) as { like_count?: number; comments_count?: number }[];
      if (items.length > 0 && followers > 0) {
        const total = items.reduce((s, m) => s + Number(m.like_count ?? 0) + Number(m.comments_count ?? 0), 0);
        engagementPct = (total / items.length / followers) * 100;
      }
    } catch {
      engagementPct = 0;
    }

    const expiresAt = expiresIn ? new Date(Date.now() + expiresIn * 1000).toISOString() : null;
    const roundedEngagement = Math.round(engagementPct * 100) / 100;

    // One Instagram account, one BrandGills account.
    if (await findPlatformAccountOwner("Instagram", String(profile.user_id), user.id)) throw new Error(ALREADY_LINKED_MESSAGE);

    const { error: dbError } = await supabase.from("social_accounts").upsert(
      {
        creator_id: user.id,
        platform: "Instagram",
        handle: profile.username ? `@${profile.username}` : String(profile.user_id),
        followers,
        engagement: roundedEngagement,
        connected: true,
        last_synced_at: new Date().toISOString(),
        access_token: accessToken,
        token_expires_at: expiresAt,
        platform_account_id: String(profile.user_id),
        ownership_verified: true,
      },
      { onConflict: "creator_id,platform" },
    );
    if (dbError) throw new Error(isUniqueViolation(dbError) ? ALREADY_LINKED_MESSAGE : dbError.message);

    await supabase.from("social_engagement_snapshots").insert({ creator_id: user.id, platform: "Instagram", followers, engagement: roundedEngagement });

    return NextResponse.redirect(
      `${appUrl}/creator/social?meta_success=${encodeURIComponent(`@${profile.username} connected — ${followers.toLocaleString("en-IN")} followers.`)}`,
    );
  } catch (err) {
    const message = friendlyError(err instanceof Error ? err.message : "Something went wrong connecting Instagram.");
    return NextResponse.redirect(`${appUrl}/creator/social?meta_error=${encodeURIComponent(message)}`);
  }
}
