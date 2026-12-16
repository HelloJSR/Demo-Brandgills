import { NextResponse, type NextRequest } from "next/server";
import { META_STATE_COOKIE } from "@/lib/meta-oauth";
import { createClient } from "@/lib/supabase/server";
import { getExternalOrigin } from "@/lib/external-origin";
import { ALREADY_LINKED_MESSAGE, findPlatformAccountOwner, isUniqueViolation } from "@/lib/identity";

const GRAPH = "https://graph.facebook.com/v19.0";

interface FacebookPage {
  id: string;
  name: string;
  access_token: string;
}

async function graphGet(path: string) {
  const res = await fetch(`${GRAPH}${path}`);
  const body = await res.json();
  if (!res.ok) throw new Error(body?.error?.message || `Graph API error (${res.status})`);
  return body;
}

export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const appUrl = getExternalOrigin(request);
  const code = url.searchParams.get("code");
  const oauthError = url.searchParams.get("error_description") || url.searchParams.get("error");

  if (oauthError) {
    return NextResponse.redirect(`${appUrl}/creator/social?meta_error=${encodeURIComponent(oauthError)}`);
  }
  if (!code) {
    return NextResponse.redirect(`${appUrl}/creator/social?meta_error=${encodeURIComponent("Missing authorization code.")}`);
  }

  const state = url.searchParams.get("state");
  const expected = request.cookies.get(META_STATE_COOKIE)?.value;
  if (!state || !expected || state !== expected) {
    return NextResponse.redirect(`${appUrl}/creator/social?meta_error=${encodeURIComponent("That Facebook login didn't start from this browser. Please try again.")}`);
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.redirect(`${appUrl}/login`);

  try {
    const appId = process.env.META_APP_ID!;
    const appSecret = process.env.META_APP_SECRET!;
    const redirectUri = process.env.META_REDIRECT_URI!;

    // 1. Exchange the auth code for a short-lived user token.
    const shortLived = await graphGet(
      `/oauth/access_token?client_id=${appId}&redirect_uri=${encodeURIComponent(redirectUri)}&client_secret=${appSecret}&code=${code}`,
    );

    // 2. Exchange for a long-lived token (~60 days).
    const longLived = await graphGet(
      `/oauth/access_token?grant_type=fb_exchange_token&client_id=${appId}&client_secret=${appSecret}&fb_exchange_token=${shortLived.access_token}`,
    );
    const userToken = longLived.access_token as string;
    const expiresIn = longLived.expires_in as number | undefined;

    // 3. List the Pages this user manages.
    const pagesData = await graphGet(`/me/accounts?access_token=${userToken}`);
    const pages = (pagesData.data ?? []) as FacebookPage[];
    if (pages.length === 0) {
      throw new Error("No Facebook Pages found. An Instagram Business account must be linked to a Facebook Page to connect.");
    }

    // 4. Find the first Page with a linked Instagram Business account.
    let igAccountId: string | null = null;
    let pageToken: string | null = null;
    let pageFanCount = 0;
    let pageName = "";
    for (const page of pages) {
      const pageDetail = await graphGet(`/${page.id}?fields=instagram_business_account,fan_count&access_token=${page.access_token}`);
      if (pageDetail.instagram_business_account) {
        igAccountId = pageDetail.instagram_business_account.id;
        pageToken = page.access_token;
        pageFanCount = Number(pageDetail.fan_count ?? 0);
        pageName = page.name;
        break;
      }
    }
    if (!igAccountId || !pageToken) {
      throw new Error("None of your Facebook Pages have a linked Instagram Business account.");
    }

    // 5. Instagram account stats.
    const igDetail = await graphGet(`/${igAccountId}?fields=username,followers_count,media_count&access_token=${pageToken}`);
    const followers = Number(igDetail.followers_count ?? 0);

    // 6. Engagement rate from the last 10 posts (avg likes+comments / followers).
    let engagementPct = 0;
    try {
      const mediaData = await graphGet(`/${igAccountId}/media?fields=like_count,comments_count&limit=10&access_token=${pageToken}`);
      const items = (mediaData.data ?? []) as { like_count?: number; comments_count?: number }[];
      if (items.length > 0 && followers > 0) {
        const totalEngagements = items.reduce((s, m) => s + Number(m.like_count ?? 0) + Number(m.comments_count ?? 0), 0);
        engagementPct = (totalEngagements / items.length / followers) * 100;
      }
    } catch {
      engagementPct = 0;
    }

    const expiresAt = expiresIn ? new Date(Date.now() + expiresIn * 1000).toISOString() : null;

    const roundedEngagement = Math.round(engagementPct * 100) / 100;

    // One Instagram / Facebook account, one BrandGills account.
    const fbPageId = pages.find((p) => p.access_token === pageToken)?.id ?? null;
    if (await findPlatformAccountOwner("Instagram", igAccountId, user.id)) throw new Error(ALREADY_LINKED_MESSAGE);
    if (fbPageId && (await findPlatformAccountOwner("Facebook", fbPageId, user.id))) throw new Error(ALREADY_LINKED_MESSAGE);

    // 7. Save Instagram (primary — this is what the connect flow is for).
    const { error: igError } = await supabase.from("social_accounts").upsert(
      {
        creator_id: user.id,
        platform: "Instagram",
        handle: igDetail.username ? `@${igDetail.username}` : igAccountId,
        followers,
        engagement: roundedEngagement,
        connected: true,
        last_synced_at: new Date().toISOString(),
        access_token: pageToken,
        token_expires_at: expiresAt,
        platform_account_id: igAccountId,
        ownership_verified: true,
      },
      { onConflict: "creator_id,platform" },
    );
    if (igError) throw new Error(isUniqueViolation(igError) ? ALREADY_LINKED_MESSAGE : igError.message);

    // 8. Also save the linked Facebook Page, since we already have its data.
    await supabase.from("social_accounts").upsert(
      {
        creator_id: user.id,
        platform: "Facebook",
        handle: pageName,
        followers: pageFanCount,
        engagement: 0,
        connected: true,
        last_synced_at: new Date().toISOString(),
        access_token: pageToken,
        token_expires_at: expiresAt,
        platform_account_id: fbPageId,
        ownership_verified: true,
      },
      { onConflict: "creator_id,platform" },
    );

    await supabase.from("social_engagement_snapshots").insert([
      { creator_id: user.id, platform: "Instagram", followers, engagement: roundedEngagement },
      { creator_id: user.id, platform: "Facebook", followers: pageFanCount, engagement: 0 },
    ]);

    return NextResponse.redirect(
      `${appUrl}/creator/social?meta_success=${encodeURIComponent(`${igDetail.username ?? "Instagram"} connected — ${followers.toLocaleString("en-IN")} followers.`)}`,
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : "Something went wrong connecting Meta.";
    return NextResponse.redirect(`${appUrl}/creator/social?meta_error=${encodeURIComponent(message)}`);
  }
}
