// AI Marketing is not open to users yet. Its pages and code stay as they are; while this
// flag is off the side menu shows a single "AI Marketing" item marked Launching soon, and
// these pages send people to that one page. Set it to true to bring everything back.
export const AI_MARKETING_LIVE = false;

const AI_MARKETING_PATHS = ["/brand/ai-studio", "/brand/marketing", "/brand/google-business", "/brand/ai-ads", "/creator/ai-studio"];

/** The "Launching soon" page for this path's portal when the path is hidden, otherwise null. */
export function hiddenAiMarketingRedirect(pathname: string): string | null {
  if (AI_MARKETING_LIVE) return null;
  const hit = AI_MARKETING_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`));
  return hit ? `/${pathname.split("/")[1]}/ai-marketing` : null;
}
