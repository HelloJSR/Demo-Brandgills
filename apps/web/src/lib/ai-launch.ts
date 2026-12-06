// AI writing and generation tools are not launched for users yet. While this flag
// is off, creators, brands and the sales team see no AI buttons ("Write with AI",
// "Improve with AI", AI replies in chat, AI Tools) and the AI actions refuse to run
// for them. The admin panel keeps its AI helpers so the team can test them.
// Set it to true on launch day to bring everything back.
const AI_TOOLS_LIVE_IN_PRODUCTION = false;

// DEV ONLY: on a local server, NEXT_PUBLIC_DEV_OPEN_PATHS=...,/ai in .env.local shows them
// again so they can be built and tested. Always ignored in production.
const DEV_AI_TOOLS =
  process.env.NODE_ENV !== "production" &&
  (process.env.NEXT_PUBLIC_DEV_OPEN_PATHS ?? "")
    .split(",")
    .map((p) => p.trim())
    .includes("/ai");

export const AI_TOOLS_LIVE = AI_TOOLS_LIVE_IN_PRODUCTION || DEV_AI_TOOLS;

/** Whether AI buttons show on this page: always in the admin panel, elsewhere only once AI is launched. */
export function aiToolsVisibleAt(pathname: string | null | undefined): boolean {
  return AI_TOOLS_LIVE || !!pathname?.startsWith("/admin");
}
