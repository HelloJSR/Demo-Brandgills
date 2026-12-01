import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { siteUrl } from "@/lib/email-template";

// The one connection to Google Business Profile. Brands sign in with the
// Google account that manages their business; BrandGills keeps the OAuth
// tokens server-side (gr_tokens, service role only).
//
// Server environment (from Google Cloud Console, with the Business Profile
// APIs enabled and access approved by Google):
//   GOOGLE_BUSINESS_CLIENT_ID
//   GOOGLE_BUSINESS_CLIENT_SECRET
// Redirect URI to register: <site>/api/google-reviews/callback

const SCOPE = "https://www.googleapis.com/auth/business.manage openid email";
export const googleConfigured = () => !!(process.env.GOOGLE_BUSINESS_CLIENT_ID && process.env.GOOGLE_BUSINESS_CLIENT_SECRET);
export const redirectUri = () => `${siteUrl()}/api/google-reviews/callback`;

export function authUrl(state: string): string {
  const p = new URLSearchParams({
    client_id: process.env.GOOGLE_BUSINESS_CLIENT_ID ?? "",
    redirect_uri: redirectUri(),
    response_type: "code",
    scope: SCOPE,
    access_type: "offline",
    prompt: "consent",
    include_granted_scopes: "true",
    state,
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${p}`;
}

interface TokenJson {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
  id_token?: string;
  error?: string;
  error_description?: string;
}
async function tokenCall(body: Record<string, string>): Promise<TokenJson> {
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: process.env.GOOGLE_BUSINESS_CLIENT_ID ?? "", client_secret: process.env.GOOGLE_BUSINESS_CLIENT_SECRET ?? "", ...body }),
    cache: "no-store",
  });
  return (await res.json().catch(() => ({}))) as TokenJson;
}

/** Code from the OAuth callback → tokens, saved for the brand. Returns the Google e-mail. */
export async function exchangeCode(brandId: string, code: string): Promise<{ email: string | null } | { error: string }> {
  const t = await tokenCall({ code, grant_type: "authorization_code", redirect_uri: redirectUri() });
  if (!t.access_token) return { error: t.error_description || t.error || "Google didn't return a token." };
  let email: string | null = null;
  try {
    email = (JSON.parse(Buffer.from((t.id_token ?? "").split(".")[1] ?? "", "base64url").toString()) as { email?: string }).email ?? null;
  } catch {
    /* no id token: fine */
  }
  const admin = createAdminClient();
  const row: Record<string, unknown> = { brand_id: brandId, access_token: t.access_token, expires_at: new Date(Date.now() + (t.expires_in ?? 3500) * 1000).toISOString(), updated_at: new Date().toISOString() };
  if (t.refresh_token) row.refresh_token = t.refresh_token;
  await admin.from("gr_tokens").upsert(row, { onConflict: "brand_id" });
  return { email };
}

/** A valid access token for the brand, refreshed when it is about to expire. */
async function accessToken(brandId: string): Promise<string | null> {
  const admin = createAdminClient();
  const { data } = await admin.from("gr_tokens").select("access_token, refresh_token, expires_at").eq("brand_id", brandId).maybeSingle();
  if (!data) return null;
  if (data.access_token && data.expires_at && new Date(data.expires_at).getTime() > Date.now() + 60000) return data.access_token;
  if (!data.refresh_token) return null;
  const t = await tokenCall({ refresh_token: data.refresh_token, grant_type: "refresh_token" });
  if (!t.access_token) {
    await admin.from("gr_connections").update({ status: "expired", last_error: t.error_description || t.error || "Google sign-in expired" }).eq("brand_id", brandId);
    return null;
  }
  await admin
    .from("gr_tokens")
    .update({ access_token: t.access_token, expires_at: new Date(Date.now() + (t.expires_in ?? 3500) * 1000).toISOString(), updated_at: new Date().toISOString() })
    .eq("brand_id", brandId);
  return t.access_token;
}

async function gapi<T>(brandId: string, url: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const token = await accessToken(brandId);
  if (!token) throw new Error("Google sign-in expired. Connect your Google Business Profile again.");
  const res = await fetch(url, {
    method: init.method ?? "GET",
    headers: { Authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: init.body ? JSON.stringify(init.body) : undefined,
    cache: "no-store",
  });
  const json = (await res.json().catch(() => ({}))) as T & { error?: { message?: string } };
  if (!res.ok) throw new Error(json.error?.message || `Google returned ${res.status}`);
  return json;
}

export interface GLocation {
  name: string;
  title: string;
  address: string | null;
  placeId: string | null;
  reviewUrl: string | null;
  lat: number | null;
  lng: number | null;
}
/** Every location the signed-in account manages. */
export async function listLocations(brandId: string): Promise<{ account: string; accountName: string; locations: GLocation[] }> {
  const acc = await gapi<{ accounts?: { name: string; accountName?: string }[] }>(brandId, "https://mybusinessaccountmanagement.googleapis.com/v1/accounts");
  const account = acc.accounts?.[0];
  if (!account) return { account: "", accountName: "", locations: [] };
  const out: GLocation[] = [];
  let page = "";
  for (let i = 0; i < 10; i++) {
    const q = new URLSearchParams({ readMask: "name,title,storefrontAddress,metadata,latlng", pageSize: "100", ...(page ? { pageToken: page } : {}) });
    const r = await gapi<{ locations?: { name: string; title: string; storefrontAddress?: { addressLines?: string[]; locality?: string }; metadata?: { placeId?: string; newReviewUri?: string }; latlng?: { latitude?: number; longitude?: number } }[]; nextPageToken?: string }>(
      brandId,
      `https://mybusinessbusinessinformation.googleapis.com/v1/${account.name}/locations?${q}`,
    );
    for (const l of r.locations ?? [])
      out.push({
        name: `${account.name}/${l.name}`,
        title: l.title,
        address: [...(l.storefrontAddress?.addressLines ?? []), l.storefrontAddress?.locality].filter(Boolean).join(", ") || null,
        placeId: l.metadata?.placeId ?? null,
        reviewUrl: l.metadata?.newReviewUri ?? (l.metadata?.placeId ? `https://search.google.com/local/writereview?placeid=${l.metadata.placeId}` : null),
        lat: l.latlng?.latitude ?? null,
        lng: l.latlng?.longitude ?? null,
      });
    if (!r.nextPageToken) break;
    page = r.nextPageToken;
  }
  return { account: account.name, accountName: account.accountName ?? "", locations: out };
}

export interface GReview {
  name: string;
  reviewer: { displayName?: string; profilePhotoUrl?: string };
  starRating: "ONE" | "TWO" | "THREE" | "FOUR" | "FIVE";
  comment?: string;
  createTime: string;
  reviewReply?: { comment: string; updateTime: string };
}
const STAR = { ONE: 1, TWO: 2, THREE: 3, FOUR: 4, FIVE: 5 } as const;
export const starsOf = (s: GReview["starRating"]) => STAR[s] ?? 3;

/** Reviews of one location (newest first), with the average rating and total. */
export async function listReviews(brandId: string, locationName: string, max = 200): Promise<{ reviews: GReview[]; average: number | null; total: number }> {
  const out: GReview[] = [];
  let page = "";
  let average: number | null = null;
  let total = 0;
  for (let i = 0; i < 10 && out.length < max; i++) {
    const q = new URLSearchParams({ pageSize: "50", orderBy: "updateTime desc", ...(page ? { pageToken: page } : {}) });
    const r = await gapi<{ reviews?: GReview[]; averageRating?: number; totalReviewCount?: number; nextPageToken?: string }>(brandId, `https://mybusiness.googleapis.com/v4/${locationName}/reviews?${q}`);
    out.push(...(r.reviews ?? []));
    average = r.averageRating ?? average;
    total = r.totalReviewCount ?? total;
    if (!r.nextPageToken) break;
    page = r.nextPageToken;
  }
  return { reviews: out, average, total };
}

/** Publish (or replace) the brand's reply on a Google review. */
export async function putReply(brandId: string, reviewName: string, comment: string): Promise<void> {
  await gapi(brandId, `https://mybusiness.googleapis.com/v4/${reviewName}/reply`, { method: "PUT", body: { comment } });
}
