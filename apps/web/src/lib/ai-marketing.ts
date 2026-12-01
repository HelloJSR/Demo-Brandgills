// AI Marketing is not open to users yet. Its pages and code stay as they are; while this
// flag is off the side menu shows a single "AI Marketing" item marked Launching soon, and
// these pages send people to that one page. Set it to true to bring everything back.
const AI_MARKETING_LIVE_IN_PRODUCTION = false;

// DEV ONLY: on a local server, NEXT_PUBLIC_DEV_OPEN_PATHS=/brand/marketing in .env.local
// also brings these sections back, so they can be built and tested. Always ignored in production.
const DEV_AI_MARKETING =
  process.env.NODE_ENV !== "production" &&
  (process.env.NEXT_PUBLIC_DEV_OPEN_PATHS ?? "")
    .split(",")
    .map((p) => p.trim())
    .includes("/brand/marketing");

export const AI_MARKETING_LIVE = AI_MARKETING_LIVE_IN_PRODUCTION || DEV_AI_MARKETING;

// Google Reviews (/brand/google-business) is its own module under "Captive Portal" now, so it isn't hidden here.
// The brand AI Content Studio (/brand/ai-studio) is open; Marketing Automation and AI Ads still wait.
const AI_MARKETING_PATHS = ["/brand/marketing", "/brand/ai-ads", "/creator/ai-studio"];

/** The "Launching soon" page for this path's portal when the path is hidden, otherwise null. */
export function hiddenAiMarketingRedirect(pathname: string): string | null {
  if (AI_MARKETING_LIVE) return null;
  const hit = AI_MARKETING_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`));
  return hit ? `/${pathname.split("/")[1]}/ai-marketing` : null;
}
