import "server-only";
import { headers } from "next/headers";

/** The local Captive Portal demo pages (copies of the real pages with sample data). */
export const DEMO_PREFIX = "/zz-captive";

/**
 * When a save comes from the local demo pages, a message to show instead of saving (the
 * demo has no signed-in brand and must never write to the database). Null everywhere
 * else, and always null on the live site.
 */
export async function isDemo(): Promise<boolean> {
  if (process.env.NODE_ENV === "production") return false;
  const referer = (await headers()).get("referer") ?? "";
  try {
    return new URL(referer).pathname.startsWith(DEMO_PREFIX);
  } catch {
    return false;
  }
}

export async function demoBlocked(): Promise<string | null> {
  if (process.env.NODE_ENV === "production") return null;
  const referer = (await headers()).get("referer") ?? "";
  try {
    if (new URL(referer).pathname.startsWith(DEMO_PREFIX)) return "Demo — this isn't saved. Everything else on the page works with sample data.";
  } catch {
    // no or odd referer: not the demo
  }
  return null;
}

/** True on the local AI Studio demo (/zz-ai-studio): the proxy marks those requests. Always false on the live site. */
export async function isStudioDemo(): Promise<boolean> {
  if (process.env.NODE_ENV === "production") return false;
  return (await headers()).get("x-bg-demo") === "ai-studio";
}
