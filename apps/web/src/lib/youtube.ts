// Server-only YouTube Data API v3 helper. Uses a plain API key (no OAuth) —
// channel stats and video stats are public data, so this works for any
// creator's channel with zero per-user login required.

const API_BASE = "https://www.googleapis.com/youtube/v3";

export interface YoutubeChannelStats {
  channelId: string;
  title: string;
  /** Channel description — used to check the ownership code. */
  description: string;
  handle: string;
  subscriberCount: number;
  viewCount: number;
  videoCount: number;
  engagementPct: number;
}

function parseChannelInput(input: string): { kind: "id" | "handle"; value: string } {
  const trimmed = input.trim();
  const urlMatch = trimmed.match(/youtube\.com\/(channel\/|@)([^/?#]+)/i);
  if (urlMatch) {
    return urlMatch[1] === "channel/" ? { kind: "id", value: urlMatch[2] } : { kind: "handle", value: urlMatch[2] };
  }
  if (/^UC[a-zA-Z0-9_-]{22}$/.test(trimmed)) return { kind: "id", value: trimmed };
  return { kind: "handle", value: trimmed.replace(/^@/, "") };
}

async function ytFetch(path: string, params: Record<string, string>) {
  const apiKey = process.env.YOUTUBE_API_KEY;
  if (!apiKey) throw new Error("YOUTUBE_API_KEY is not configured.");
  const url = new URL(`${API_BASE}${path}`);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  url.searchParams.set("key", apiKey);
  const res = await fetch(url.toString());
  const body = await res.json();
  if (!res.ok) throw new Error(body?.error?.message || `YouTube API error (${res.status})`);
  return body;
}

export async function fetchYoutubeChannelStats(channelInput: string): Promise<YoutubeChannelStats> {
  const parsed = parseChannelInput(channelInput);
  const channelParams: Record<string, string> =
    parsed.kind === "id" ? { id: parsed.value } : { forHandle: parsed.value.startsWith("@") ? parsed.value : `@${parsed.value}` };

  const channelData = await ytFetch("/channels", { part: "snippet,statistics,contentDetails", ...channelParams });
  const channel = channelData.items?.[0];
  if (!channel) throw new Error("No YouTube channel found for that handle or URL.");

  const subscriberCount = Number(channel.statistics?.subscriberCount ?? 0);
  const viewCount = Number(channel.statistics?.viewCount ?? 0);
  const videoCount = Number(channel.statistics?.videoCount ?? 0);
  const uploadsPlaylistId = channel.contentDetails?.relatedPlaylists?.uploads as string | undefined;

  let engagementPct = 0;
  if (uploadsPlaylistId) {
    try {
      const playlistData = await ytFetch("/playlistItems", {
        part: "contentDetails",
        playlistId: uploadsPlaylistId,
        maxResults: "10",
      });
      const videoIds = (playlistData.items ?? [])
        .map((item: { contentDetails?: { videoId?: string } }) => item.contentDetails?.videoId)
        .filter(Boolean) as string[];

      if (videoIds.length > 0) {
        const videosData = await ytFetch("/videos", { part: "statistics", id: videoIds.join(",") });
        let totalViews = 0;
        let totalEngagements = 0;
        for (const v of videosData.items ?? []) {
          const stats = v.statistics ?? {};
          totalViews += Number(stats.viewCount ?? 0);
          totalEngagements += Number(stats.likeCount ?? 0) + Number(stats.commentCount ?? 0);
        }
        engagementPct = totalViews > 0 ? (totalEngagements / totalViews) * 100 : 0;
      }
    } catch {
      // Engagement is best-effort — a failure here shouldn't block the
      // follower count, which is the more important number.
      engagementPct = 0;
    }
  }

  return {
    channelId: channel.id,
    title: channel.snippet?.title ?? channelInput,
    description: String(channel.snippet?.description ?? ""),
    handle: channel.snippet?.customUrl ?? channelInput,
    subscriberCount,
    viewCount,
    videoCount,
    engagementPct: Math.round(engagementPct * 100) / 100,
  };
}
