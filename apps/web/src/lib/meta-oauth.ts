// Instagram / Facebook connect (Creator → Social Accounts). Shared by
// app/api/auth/instagram/*, app/api/auth/meta/*, the "Sync now" button and the
// daily sync cron.

/** httpOnly cookies holding the OAuth `state` between connect and callback, so a
 *  login that didn't start in this browser can't attach someone else's account. */
export const IG_STATE_COOKIE = "bg_ig_oauth_state";
export const META_STATE_COOKIE = "bg_meta_oauth_state";

/** Instagram accounts arrive two ways: "Instagram login" gives an Instagram token
 *  (starts with "IG") read from graph.instagram.com; "Facebook login" gives a
 *  Page token read from graph.facebook.com. Same fields on both. */
function instagramGraphBase(token: string): string {
  return token.startsWith("IG") ? "https://graph.instagram.com" : "https://graph.facebook.com/v19.0";
}

async function getJson(url: string, fallback: string) {
  const res = await fetch(url);
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body?.error?.message || fallback);
  return body;
}

/** Followers and engagement % (average likes + comments on the last 10 posts ÷ followers).
 *  Throws when Instagram refuses (expired token etc.) so callers keep the last good numbers. */
export async function fetchInstagramStats(accountId: string, token: string): Promise<{ followers: number; engagement: number }> {
  const base = instagramGraphBase(token);
  const detail = await getJson(`${base}/${accountId}?fields=followers_count&access_token=${token}`, "Instagram refresh failed.");
  const followers = Number(detail.followers_count ?? 0);
  let engagementPct = 0;
  try {
    const media = await getJson(`${base}/${accountId}/media?fields=like_count,comments_count&limit=10&access_token=${token}`, "");
    const items = (media.data ?? []) as { like_count?: number; comments_count?: number }[];
    if (items.length > 0 && followers > 0) {
      const total = items.reduce((s, m) => s + Number(m.like_count ?? 0) + Number(m.comments_count ?? 0), 0);
      engagementPct = (total / items.length / followers) * 100;
    }
  } catch {
    engagementPct = 0;
  }
  return { followers, engagement: Math.round(engagementPct * 100) / 100 };
}

/** Facebook Page likes. Throws when Facebook refuses. */
export async function fetchFacebookFans(pageId: string, token: string): Promise<number> {
  const detail = await getJson(`https://graph.facebook.com/v19.0/${pageId}?fields=fan_count&access_token=${token}`, "Facebook refresh failed.");
  return Number(detail.fan_count ?? 0);
}
