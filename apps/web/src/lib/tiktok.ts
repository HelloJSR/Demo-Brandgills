// TikTok Login Kit (Creator → Social Accounts → "Verify & connect TikTok").
// Shared by app/api/auth/tiktok/connect and /callback.

/** httpOnly cookie holding the OAuth `state` between connect and callback. */
export const TIKTOK_STATE_COOKIE = "bg_tiktok_oauth_state";

// basic: open_id, display name · profile: @username · stats: follower / like / video counts.
export const TIKTOK_SCOPES = ["user.info.basic", "user.info.profile", "user.info.stats"];

export const TIKTOK_AUTHORIZE_URL = "https://www.tiktok.com/v2/auth/authorize/";
export const TIKTOK_TOKEN_URL = "https://open.tiktokapis.com/v2/oauth/token/";
export const TIKTOK_USER_URL = "https://open.tiktokapis.com/v2/user/info/?fields=open_id,display_name,username,follower_count,likes_count,video_count";
