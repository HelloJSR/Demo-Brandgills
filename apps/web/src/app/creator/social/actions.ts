"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { fetchYoutubeChannelStats } from "@/lib/youtube";
import { ALREADY_LINKED_MESSAGE, VERIFIED_ONLY_PLATFORMS, findHandleOwner, findPlatformAccountOwner, isUniqueViolation, normalizeHandle, ownershipCode } from "@/lib/identity";

export type ActionState = { error?: string; success?: string } | undefined;

const PLATFORMS = ["Instagram", "Facebook", "YouTube", "LinkedIn", "TikTok", "X", "Pinterest", "Snapchat", "Website"];

/** Appends a point to the creator's engagement history — this is what lets
    the Social Performance chart show a real month-by-month trend instead of
    only ever having "now". Called from every path that sets followers/
    engagement (manual entry, YouTube fetch, Meta OAuth connect/refresh). */
async function logEngagementSnapshot(
  supabase: Awaited<ReturnType<typeof createClient>>,
  creatorId: string,
  platform: string,
  followers: number,
  engagement: number,
) {
  await supabase.from("social_engagement_snapshots").insert({ creator_id: creatorId, platform, followers, engagement });
}

export async function upsertSocialAccount(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const profile = await getCurrentProfile();
  const supabase = await createClient();

  const platform = String(formData.get("platform") ?? "");
  const handle = String(formData.get("handle") ?? "").trim();
  const followersRaw = String(formData.get("followers") ?? "0").trim();
  const engagementRaw = String(formData.get("engagement") ?? "0").trim();

  if (!PLATFORMS.includes(platform)) return { error: "Choose a valid platform." };
  // Instagram, Facebook and YouTube are linked by logging in / proving
  // ownership — typing someone else's handle must never work.
  if (VERIFIED_ONLY_PLATFORMS.has(platform)) return { error: `${platform} has to be connected with its own verified login, not typed in.` };
  if (!handle) return { error: "Enter a handle or URL." };

  // One handle, one BrandGills account.
  const key = normalizeHandle(platform, handle);
  if (!key) return { error: "That doesn't look like a valid handle or URL." };
  if (await findHandleOwner(platform, key, profile.id)) return { error: ALREADY_LINKED_MESSAGE };

  const followers = Number(followersRaw) || 0;
  const engagement = Number(engagementRaw) || 0;

  // A login-verified account (Snapchat) isn't downgraded to self-reported by typing over it.
  const { data: current } = await supabase.from("social_accounts").select("ownership_verified").eq("creator_id", profile.id).eq("platform", platform).maybeSingle();
  if (current?.ownership_verified) return { error: `${platform} is already verified — update your numbers on its card instead.` };

  const { error } = await supabase.from("social_accounts").upsert(
    {
      creator_id: profile.id,
      platform,
      handle,
      followers,
      engagement,
      connected: true,
      ownership_verified: false,
      last_synced_at: new Date().toISOString(),
    },
    { onConflict: "creator_id,platform" },
  );

  if (error) return { error: isUniqueViolation(error) ? ALREADY_LINKED_MESSAGE : error.message };
  await logEngagementSnapshot(supabase, profile.id, platform, followers, engagement);
  revalidatePath("/creator/social");
  revalidatePath("/creator/dashboard");
  return { success: `${platform} added — it shows as self-reported until you verify it.` };
}

/** Followers / engagement for an account verified by login that doesn't share
 *  numbers (Snapchat) — the handle and the verified link stay as they are. */
export async function updateVerifiedStats(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const profile = await getCurrentProfile();
  const supabase = await createClient();
  const platform = String(formData.get("platform") ?? "");
  if (platform !== "Snapchat") return { error: "Choose a valid platform." };
  const followers = Math.max(0, Math.round(Number(formData.get("followers") ?? 0) || 0));
  const engagement = Math.max(0, Math.min(100, Number(formData.get("engagement") ?? 0) || 0));

  const { data, error } = await supabase
    .from("social_accounts")
    .update({ followers, engagement, last_synced_at: new Date().toISOString() })
    .eq("creator_id", profile.id)
    .eq("platform", platform)
    .eq("ownership_verified", true)
    .select("id");
  if (error) return { error: error.message };
  if (!data?.length) return { error: `Verify ${platform} first.` };
  await logEngagementSnapshot(supabase, profile.id, platform, followers, engagement);
  revalidatePath("/creator/social");
  revalidatePath("/creator/dashboard");
  return { success: `${platform} numbers updated.` };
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

  // One channel, one BrandGills account…
  if (await findPlatformAccountOwner("YouTube", stats.channelId, profile.id)) return { error: ALREADY_LINKED_MESSAGE };
  const key = normalizeHandle("YouTube", stats.handle || stats.title);
  if (key && (await findHandleOwner("YouTube", key, profile.id))) return { error: ALREADY_LINKED_MESSAGE };

  // …and only the channel's real owner can link it: the code has to be in the
  // channel description, which only someone who can edit the channel can do.
  const code = ownershipCode(profile.id);
  if (!stats.description.toUpperCase().includes(code)) {
    return {
      error: `To prove this channel is yours, add the code ${code} to your YouTube channel description (YouTube Studio → Customization → Basic info), save, then press Verify & Connect again. You can remove it afterwards.`,
    };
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
      ownership_verified: true,
      platform_account_id: stats.channelId,
      last_synced_at: new Date().toISOString(),
    },
    { onConflict: "creator_id,platform" },
  );
  if (error) return { error: isUniqueViolation(error) ? ALREADY_LINKED_MESSAGE : error.message };
  await logEngagementSnapshot(supabase, profile.id, "YouTube", stats.subscriberCount, stats.engagementPct);

  revalidatePath("/creator/social");
  revalidatePath("/creator/dashboard");
  return { success: `${stats.title} verified and connected — ${stats.subscriberCount.toLocaleString("en-IN")} subscribers.` };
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
  await logEngagementSnapshot(supabase, profile.id, "YouTube", stats.subscriberCount, stats.engagementPct);
  revalidatePath("/creator/social");
  revalidatePath("/creator/dashboard");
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

      const roundedEngagement = Math.round(engagementPct * 100) / 100;
      await supabase
        .from("social_accounts")
        .update({ followers, engagement: roundedEngagement, last_synced_at: new Date().toISOString() })
        .eq("id", id);
      await logEngagementSnapshot(supabase, profile.id, "Instagram", followers, roundedEngagement);
    } else if (account.platform === "Facebook") {
      const res = await fetch(
        `https://graph.facebook.com/v19.0/${account.platform_account_id}?fields=fan_count&access_token=${account.access_token}`,
      );
      const detail = await res.json();
      const followers = Number(detail.fan_count ?? 0);
      await supabase.from("social_accounts").update({ followers, last_synced_at: new Date().toISOString() }).eq("id", id);
      await logEngagementSnapshot(supabase, profile.id, "Facebook", followers, 0);
    }
  } catch {
    // Best-effort refresh — leave the last known good numbers in place on failure.
  }
  revalidatePath("/creator/social");
  revalidatePath("/creator/dashboard");
}
