// Sign in with X (OAuth 2.0 + PKCE) — Creator → Social Accounts → "Verify & connect X".
// Shared by app/api/auth/x/connect and /callback.

/** httpOnly cookie holding the OAuth `state` and PKCE verifier between connect and callback. */
export const X_STATE_COOKIE = "bg_x_oauth_state";
export const X_VERIFIER_COOKIE = "bg_x_oauth_verifier";

// users.read gives the profile + public_metrics (followers); it needs tweet.read alongside.
export const X_SCOPES = ["users.read", "tweet.read"];

export const X_AUTHORIZE_URL = "https://x.com/i/oauth2/authorize";
export const X_TOKEN_URL = "https://api.x.com/2/oauth2/token";
export const X_ME_URL = "https://api.x.com/2/users/me?user.fields=public_metrics,username,name";
