"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { fetchYoutubeChannelStats } from "@/lib/youtube";

export type ActionState = { error?: string; success?: string } | undefined;

const PLATFORMS = ["Instagram", "Facebook", "YouTube", "LinkedIn", "TikTok", "X", "Pinterest", "Snapchat", "Website"];

export async function upsertSocialAccount(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const profile = await getCurrentProfile();
  const supabase = await createClient();

  const platform = String(formData.get("platform") ?? "");
  const handle = String(formData.get("handle") ?? "").trim();
  const followersRaw = String(formData.get("followers") ?? "0").trim();
  const engagementRaw = String(formData.get("engagement") ?? "0").trim();

  if (!PLATFORMS.includes(platform)) return { error: "Choose a valid platform." };
  if (!handle) return { error: "Enter a handle or URL." };

  const { error } = await supabase.from("social_accounts").upsert(
    {
      creator_id: profile.id,
      platform,
      handle,
      followers: Number(followersRaw) || 0,
      engagement: Number(engagementRaw) || 0,
      connected: true,
      last_synced_at: new Date().toISOString(),
    },
    { onConflict: "creator_id,platform" },
  );

  if (error) return { error: error.message };
  revalidatePath("/creator/social");
  return { success: `${platform} connected.` };
}

export async function removeSocialAccount(id: string) {
  const profile = await getCurrentProfile();
  const supabase = await createClient();
  await supabase.from("social_accounts").delete().eq("id", id).eq("creator_id", profile.id);
  revalidatePath("/creator/social");
}

// Real auto-detection — no manual follower/engagement entry. Fetches public
// channel stats directly from the YouTube Data API using a channel handle
// or URL; no OAuth login needed since this is all public data.
export async function connectYoutubeChannel(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const profile = await getCurrentProfile();
  const channelInput = String(formData.get("channel_input") ?? "").trim();
  if (!channelInput) return { error: "Enter your channel handle or URL." };

  let stats;
  try {
    stats = await fetchYoutubeChannelStats(channelInput);
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Could not fetch that channel." };
  }

  const supabase = await createClient();
  const { error } = await supabase.from("social_accounts").upsert(
    {
      creator_id: profile.id,
      platform: "YouTube",
      handle: stats.handle || stats.title,
      followers: stats.subscriberCount,
      engagement: stats.engagementPct,
      connected: true,
      last_synced_at: new Date().toISOString(),
    },
    { onConflict: "creator_id,platform" },
  );
  if (error) return { error: error.message };

  revalidatePath("/creator/social");
  return { success: `${stats.title} connected — ${stats.subscriberCount.toLocaleString("en-IN")} subscribers.` };
}

export async function refreshYoutubeChannel(id: string, handle: string) {
  const profile = await getCurrentProfile();
  const stats = await fetchYoutubeChannelStats(handle);
  const supabase = await createClient();
  await supabase
    .from("social_accounts")
    .update({
      followers: stats.subscriberCount,
      engagement: stats.engagementPct,
      last_synced_at: new Date().toISOString(),
    })
    .eq("id", id)
    .eq("creator_id", profile.id);
  revalidatePath("/creator/social");
}

// Re-pulls stats for an already-connected Instagram/Facebook account using
// its stored token — no need to send the creator through login again (the
// long-lived token is valid ~60 days). Instagram accounts are refreshed via
// the Instagram Login API (graph.instagram.com); Facebook Pages via the
// regular Graph API (graph.facebook.com) — separate credential pairs.
export async function refreshMetaAccount(id: string) {
  const profile = await getCurrentProfile();
  const supabase = await createClient();
  const { data: account } = await supabase
    .from("social_accounts")
    .select("platform, access_token, platform_account_id")
    .eq("id", id)
    .eq("creator_id", profile.id)
    .single();
  if (!account?.access_token || !account.platform_account_id) return;

  try {
    if (account.platform === "Instagram") {
      const res = await fetch(
        `https://graph.instagram.com/${account.platform_account_id}?fields=followers_count&access_token=${account.access_token}`,
      );
      const detail = await res.json();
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

      await supabase
        .from("social_accounts")
        .update({ followers, engagement: Math.round(engagementPct * 100) / 100, last_synced_at: new Date().toISOString() })
        .eq("id", id);
    } else if (account.platform === "Facebook") {
      const res = await fetch(
        `https://graph.facebook.com/v19.0/${account.platform_account_id}?fields=fan_count&access_token=${account.access_token}`,
      );
      const detail = await res.json();
      await supabase
        .from("social_accounts")
        .update({ followers: Number(detail.fan_count ?? 0), last_synced_at: new Date().toISOString() })
        .eq("id", id);
    }
  } catch {
    // Best-effort refresh — leave the last known good numbers in place on failure.
  }
  revalidatePath("/creator/social");
}
