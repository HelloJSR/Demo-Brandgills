// The AI Studio demo (/zz-ai-studio, dev only): who the demo brand is, and the request
// header the proxy sets on demo requests. No server-only imports: the proxy reads this.

export const STUDIO_DEMO_PREFIX = "/zz-ai-studio";
/** Set by the proxy on /zz-ai-studio requests (never on the live site): the value is "ai-studio". */
export const DEMO_HEADER = "x-bg-demo";
export const STUDIO_BRAND_ID = "00000000-0000-4000-8000-00000000b5e0";

/** The signed-in brand the demo pages see (ASCII only: it travels in a request header). */
export const STUDIO_PROFILE = {
  id: STUDIO_BRAND_ID,
  account_type: "brand",
  role: "brand",
  status: "active",
  email: "demo@example.com",
  full_name: "Riya Kapoor",
  business_name: "Brew & Co",
  country: "IN",
  mobile: null,
  avatar_url: null,
  metadata: { city: "Mumbai", state: "Maharashtra", business_type: "cafe" },
  credits: 1994,
  membership_plan: "Pro",
  membership_expires_at: "2027-06-30T00:00:00.000Z",
  created_at: "2026-01-15T10:00:00.000Z",
};

/** Where a /brand/… page opened from the demo is shown inside the demo instead. */
export function studioDemoPath(path: string): string | null {
  if (path === "/brand/ai-studio" || path.startsWith("/brand/ai-studio/")) return STUDIO_DEMO_PREFIX + path.slice("/brand/ai-studio".length);
  if (path.startsWith("/brand/email-editor/") || path.startsWith("/brand/message-editor/")) return STUDIO_DEMO_PREFIX + path.slice("/brand".length);
  return null;
}
