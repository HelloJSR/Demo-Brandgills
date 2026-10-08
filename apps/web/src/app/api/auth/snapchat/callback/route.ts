import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getExternalOrigin } from "@/lib/external-origin";
import { ALREADY_LINKED_MESSAGE, findPlatformAccountOwner, isUniqueViolation } from "@/lib/identity";
import { SNAP_ME_URL, SNAP_STATE_COOKIE, SNAP_TOKEN_URL } from "@/lib/snapchat";

// Snapchat sends the creator back here after "Allow". Checks the state cookie,
// swaps the code for a token, reads who logged in (display name + stable
// account id) and saves the Snapchat account as a verified owner. Follower
// numbers aren't shared by Snapchat, so whatever the creator entered is kept.

function friendlyError(raw: string): string {
  const m = raw.toLowerCase();
  if (m.includes("access_denied") || m.includes("denied") || m.includes("cancel")) return "Snapchat connection was cancelled. Click “Verify & connect Snapchat” again and tap Continue.";
  if (m.includes("redirect")) return "Snapchat rejected the return address (redirect URI). The admin needs the same URL in the Snap Kit app and in SNAPCHAT_REDIRECT_URI.";
  if (m.includes("invalid_client") || m.includes("client")) return "Snapchat app ID / secret is wrong. The admin needs to check SNAPCHAT_CLIENT_ID and SNAPCHAT_CLIENT_SECRET.";
  if (m.includes("scope")) return "Snapchat refused the requested permissions. The admin needs to enable Display Name, Bitmoji and External ID in the Snap Kit app.";
  if (m.includes("invalid_grant") || m.includes("expired")) return "That Snapchat login link expired. Please click “Verify & connect Snapchat” again.";
  if (m.includes("demo") || m.includes("not authorized") || m.includes("unauthorized")) return "This Snapchat account isn't allowed yet: the BrandGills Snap app is in testing, so only accounts added as demo users can connect. Ask the admin to add you.";
  return raw;
}

export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const appUrl = getExternalOrigin(request);
  const back = (key: "meta_error" | "meta_success", msg: string) => {
    const res = NextResponse.redirect(`${appUrl}/creator/social?${key}=${encodeURIComponent(msg)}`);
    res.cookies.set(SNAP_STATE_COOKIE, "", { path: "/api/auth/snapchat", maxAge: 0 });
    return res;
  };

  const oauthError = url.searchParams.get("error_description") || url.searchParams.get("error");
  if (oauthError) return back("meta_error", friendlyError(oauthError));

  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const expected = request.cookies.get(SNAP_STATE_COOKIE)?.value;
  if (!code) return back("meta_error", "Missing authorization code.");
  if (!state || !expected || state !== expected) return back("meta_error", "That Snapchat login didn't start from this browser. Please try again.");

  const clientId = process.env.SNAPCHAT_CLIENT_ID;
  const clientSecret = process.env.SNAPCHAT_CLIENT_SECRET;
  const redirectUri = process.env.SNAPCHAT_REDIRECT_URI;
  if (!clientId || !clientSecret || !redirectUri) return back("meta_error", "Snapchat login is not configured yet.");

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.redirect(`${appUrl}/login`);

  try {
    // 1. Code → access token (confidential client: id + secret as Basic auth).
    const tokenRes = await fetch(SNAP_TOKEN_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        Authorization: `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString("base64")}`,
      },
      body: new URLSearchParams({ grant_type: "authorization_code", code, redirect_uri: redirectUri, client_id: clientId }),
    });
    const tokenData = (await tokenRes.json().catch(() => ({}))) as { access_token?: string; error?: string; error_description?: string };
    if (!tokenRes.ok || !tokenData.access_token) throw new Error(tokenData.error_description || tokenData.error || "Snapchat token exchange failed.");

    // 2. Who logged in.
    const meRes = await fetch(SNAP_ME_URL, {
      method: "POST",
      headers: { Authorization: `Bearer ${tokenData.access_token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ query: "{me{externalId displayName bitmoji{avatar}}}" }),
    });
    const meData = (await meRes.json().catch(() => ({}))) as { data?: { me?: { externalId?: string; displayName?: string } }; errors?: { message?: string }[] };
    const me = meData.data?.me;
    if (!meRes.ok || !me?.externalId) throw new Error(meData.errors?.[0]?.message || "Could not read your Snapchat profile.");
    const externalId = me.externalId;
    const displayName = (me.displayName || "Snapchat").trim().slice(0, 60);

    // 3. One Snapchat account, one BrandGills account.
    if (await findPlatformAccountOwner("Snapchat", externalId, user.id)) throw new Error(ALREADY_LINKED_MESSAGE);

    // Keep any follower / engagement numbers the creator already entered.
    const { data: existing } = await supabase.from("social_accounts").select("followers, engagement").eq("creator_id", user.id).eq("platform", "Snapchat").maybeSingle();
    const row = {
      creator_id: user.id,
      platform: "Snapchat",
      handle: displayName,
      followers: Number(existing?.followers ?? 0),
      engagement: Number(existing?.engagement ?? 0),
      connected: true,
      ownership_verified: true,
      platform_account_id: externalId,
      last_synced_at: new Date().toISOString(),
    };
    let { error } = await supabase.from("social_accounts").upsert(row, { onConflict: "creator_id,platform" });
    // Before migration 0063 a display name can collide with someone else's
    // handle ("Riya") — the account id is what's unique, so disambiguate.
    if (isUniqueViolation(error)) {
      ({ error } = await supabase.from("social_accounts").upsert({ ...row, handle: `${displayName} · ${externalId.replace(/[^A-Za-z0-9]/g, "").slice(0, 5)}` }, { onConflict: "creator_id,platform" }));
    }
    if (error) throw new Error(isUniqueViolation(error) ? ALREADY_LINKED_MESSAGE : error.message);

    return back("meta_success", `Snapchat verified — connected as ${displayName}. Add your follower count on the Snapchat card.`);
  } catch (err) {
    return back("meta_error", friendlyError(err instanceof Error ? err.message : "Something went wrong connecting Snapchat."));
  }
}
