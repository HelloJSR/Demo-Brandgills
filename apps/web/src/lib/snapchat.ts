// Snap Login Kit (Creator → Social Accounts → "Verify & connect Snapchat").
// Shared by app/api/auth/snapchat/connect and /callback.

/** httpOnly cookie holding the OAuth `state` between connect and callback. */
export const SNAP_STATE_COOKIE = "bg_snap_oauth_state";

export const SNAP_SCOPES = [
  "https://auth.snapchat.com/oauth2/api/user.display_name",
  "https://auth.snapchat.com/oauth2/api/user.bitmoji.avatar",
  "https://auth.snapchat.com/oauth2/api/user.external_id",
];

export const SNAP_AUTHORIZE_URL = "https://accounts.snapchat.com/accounts/oauth2/auth";
export const SNAP_TOKEN_URL = "https://accounts.snapchat.com/accounts/oauth2/token";
/** Login Kit user data (GraphQL). */
export const SNAP_ME_URL = "https://kit.snapchat.com/v1/me";
