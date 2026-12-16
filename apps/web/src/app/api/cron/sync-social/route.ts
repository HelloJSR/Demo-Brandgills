import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { fetchYoutubeChannelStats } from "@/lib/youtube";
import { fetchFacebookFans, fetchInstagramStats } from "@/lib/meta-oauth";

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
  return fetchInstagramStats(account.platform_account_id, account.access_token);
}

async function syncFacebook(account: SocialAccountRow) {
  if (!account.access_token || !account.platform_account_id) throw new Error("Missing Facebook token.");
  return { followers: await fetchFacebookFans(account.platform_account_id, account.access_token), engagement: undefined as number | undefined };
}

export async function GET(request: Request) {
  const authHeader = request.headers.get("authorization");
  if (!process.env.CRON_SECRET || authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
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
