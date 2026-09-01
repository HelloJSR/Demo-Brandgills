import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { fetchYoutubeChannelStats } from "@/lib/youtube";

// Runs daily via Vercel Cron (see vercel.json). Re-pulls follower/engagement
// numbers for every connected account across every creator, so profiles stay
// fresh without anyone having to click the manual "Sync now" button.

interface SocialAccountRow {
  id: string;
  platform: string;
  handle: string;
  access_token: string | null;
  platform_account_id: string | null;
}

async function syncYoutube(account: SocialAccountRow) {
  const stats = await fetchYoutubeChannelStats(account.handle);
  return { followers: stats.subscriberCount, engagement: stats.engagementPct };
}

async function syncInstagram(account: SocialAccountRow) {
  if (!account.access_token || !account.platform_account_id) throw new Error("Missing Instagram token.");
  const res = await fetch(
    `https://graph.instagram.com/${account.platform_account_id}?fields=followers_count&access_token=${account.access_token}`,
  );
  const detail = await res.json();
  if (!res.ok) throw new Error(detail?.error?.message || "Instagram refresh failed.");
  const followers = Number(detail.followers_count ?? 0);

  const mediaRes = await fetch(
    `https://graph.instagram.com/${account.platform_account_id}/media?fields=like_count,comments_count&limit=10&access_token=${account.access_token}`,
  );
  const mediaData = await mediaRes.json();
  const items = (mediaData.data ?? []) as { like_count?: number; comments_count?: number }[];
  let engagementPct = 0;
  if (items.length > 0 && followers > 0) {
    const total = items.reduce((s, m) => s + Number(m.like_count ?? 0) + Number(m.comments_count ?? 0), 0);
    engagementPct = (total / items.length / followers) * 100;
  }
  return { followers, engagement: Math.round(engagementPct * 100) / 100 };
}

async function syncFacebook(account: SocialAccountRow) {
  if (!account.access_token || !account.platform_account_id) throw new Error("Missing Facebook token.");
  const res = await fetch(
    `https://graph.facebook.com/v19.0/${account.platform_account_id}?fields=fan_count&access_token=${account.access_token}`,
  );
  const detail = await res.json();
  if (!res.ok) throw new Error(detail?.error?.message || "Facebook refresh failed.");
  return { followers: Number(detail.fan_count ?? 0), engagement: undefined as number | undefined };
}

export async function GET(request: Request) {
  const authHeader = request.headers.get("authorization");
  if (authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const supabase = createAdminClient();
  const { data: accounts, error } = await supabase
    .from("social_accounts")
    .select("id, platform, handle, access_token, platform_account_id")
    .in("platform", ["YouTube", "Instagram", "Facebook"]);

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  let synced = 0;
  const failed: { id: string; platform: string; error: string }[] = [];

  for (const account of (accounts ?? []) as SocialAccountRow[]) {
    try {
      const result =
        account.platform === "YouTube"
          ? await syncYoutube(account)
          : account.platform === "Instagram"
            ? await syncInstagram(account)
            : await syncFacebook(account);

      const update: Record<string, unknown> = { followers: result.followers, last_synced_at: new Date().toISOString() };
      if (result.engagement !== undefined) update.engagement = result.engagement;

      const { error: updateError } = await supabase.from("social_accounts").update(update).eq("id", account.id);
      if (updateError) throw new Error(updateError.message);
      synced += 1;
    } catch (err) {
      failed.push({ id: account.id, platform: account.platform, error: err instanceof Error ? err.message : "Unknown error" });
    }
  }

  return NextResponse.json({ total: accounts?.length ?? 0, synced, failed });
}
