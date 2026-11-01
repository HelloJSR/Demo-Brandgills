import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getExternalOrigin } from "@/lib/external-origin";
import { ALREADY_LINKED_MESSAGE, findPlatformAccountOwner, isUniqueViolation } from "@/lib/identity";
import { X_ME_URL, X_STATE_COOKIE, X_TOKEN_URL, X_VERIFIER_COOKIE } from "@/lib/x-login";

// X sends the creator back here after "Authorize app". Checks the state cookie,
// swaps the code (+ PKCE verifier) for a token, reads the profile + follower
// count and saves the X account as a verified owner. Engagement needs the
// timeline, so whatever the creator already entered is kept.

function friendlyError(raw: string): string {
  const m = raw.toLowerCase();
  if (m.includes("access_denied") || m.includes("denied") || m.includes("cancel")) return "X connection was cancelled. Click “Verify & connect X” again and tap Authorize app.";
  if (m.includes("redirect")) return "X rejected the return address (callback URL). The admin needs the same URL in the X developer app and in X_REDIRECT_URI.";
  if (m.includes("invalid_client") || m.includes("client")) return "X client ID / secret is wrong. The admin needs to check X_CLIENT_ID and X_CLIENT_SECRET.";
  if (m.includes("scope")) return "X refused the requested permissions. The admin needs to enable OAuth 2.0 with Read access (users.read, tweet.read) in the X app.";
  if (m.includes("invalid_grant") || m.includes("expired") || m.includes("verifier")) return "That X login link expired. Please click “Verify & connect X” again.";
  if (m.includes("429") || m.includes("too many") || m.includes("rate")) return "X is limiting requests right now (the free API tier allows very few). Please try again in a few minutes.";
  return raw;
}

export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const appUrl = getExternalOrigin(request);
  const back = (key: "meta_error" | "meta_success", msg: string) => {
    const res = NextResponse.redirect(`${appUrl}/creator/social?${key}=${encodeURIComponent(msg)}`);
    res.cookies.set(X_STATE_COOKIE, "", { path: "/api/auth/x", maxAge: 0 });
    res.cookies.set(X_VERIFIER_COOKIE, "", { path: "/api/auth/x", maxAge: 0 });
    return res;
  };

  const oauthError = url.searchParams.get("error_description") || url.searchParams.get("error");
  if (oauthError) return back("meta_error", friendlyError(oauthError));

  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const expected = request.cookies.get(X_STATE_COOKIE)?.value;
  const verifier = request.cookies.get(X_VERIFIER_COOKIE)?.value;
  if (!code) return back("meta_error", "Missing authorization code.");
  if (!state || !expected || state !== expected || !verifier) return back("meta_error", "That X login didn't start from this browser. Please try again.");

  const clientId = process.env.X_CLIENT_ID;
  const clientSecret = process.env.X_CLIENT_SECRET;
  const redirectUri = process.env.X_REDIRECT_URI;
  if (!clientId || !clientSecret || !redirectUri) return back("meta_error", "X login is not configured yet.");

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.redirect(`${appUrl}/login`);

  try {
    // 1. Code → access token (confidential client: id + secret as Basic auth).
    const tokenRes = await fetch(X_TOKEN_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        Authorization: `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString("base64")}`,
      },
      body: new URLSearchParams({ grant_type: "authorization_code", code, redirect_uri: redirectUri, code_verifier: verifier, client_id: clientId }),
    });
    const tokenData = (await tokenRes.json().catch(() => ({}))) as { access_token?: string; expires_in?: number; error?: string; error_description?: string };
    if (!tokenRes.ok || !tokenData.access_token) throw new Error(tokenData.error_description || tokenData.error || (tokenRes.status === 429 ? "429" : "X token exchange failed."));

    // 2. Who logged in + their numbers.
    const meRes = await fetch(X_ME_URL, { headers: { Authorization: `Bearer ${tokenData.access_token}` } });
    const meData = (await meRes.json().catch(() => ({}))) as {
      data?: { id?: string; username?: string; name?: string; public_metrics?: { followers_count?: number } };
      detail?: string;
      title?: string;
    };
    const me = meData.data;
    if (!meRes.ok || !me?.id) throw new Error(meRes.status === 429 ? "429" : meData.detail || meData.title || "Could not read your X profile.");
    const handle = me.username ? `@${me.username}` : (me.name || "X").slice(0, 60);
    const followers = Number(me.public_metrics?.followers_count ?? 0);

    // 3. One X account, one BrandGills account.
    if (await findPlatformAccountOwner("X", me.id, user.id)) throw new Error(ALREADY_LINKED_MESSAGE);

    // Keep the engagement the creator already entered.
    const { data: existing } = await supabase.from("social_accounts").select("engagement").eq("creator_id", user.id).eq("platform", "X").maybeSingle();
    const engagement = Number(existing?.engagement ?? 0);
    const expiresAt = tokenData.expires_in ? new Date(Date.now() + tokenData.expires_in * 1000).toISOString() : null;

    const { error } = await supabase.from("social_accounts").upsert(
      {
        creator_id: user.id,
        platform: "X",
        handle,
        followers,
        engagement,
        connected: true,
        ownership_verified: true,
        platform_account_id: me.id,
        access_token: tokenData.access_token,
        token_expires_at: expiresAt,
        last_synced_at: new Date().toISOString(),
      },
      { onConflict: "creator_id,platform" },
    );
    if (error) throw new Error(isUniqueViolation(error) ? ALREADY_LINKED_MESSAGE : error.message);

    await supabase.from("social_engagement_snapshots").insert({ creator_id: user.id, platform: "X", followers, engagement });

    return back("meta_success", `${handle} connected — ${followers.toLocaleString("en-IN")} followers.`);
  } catch (err) {
    return back("meta_error", friendlyError(err instanceof Error ? err.message : "Something went wrong connecting X."));
  }
}
