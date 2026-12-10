import { type NextRequest, NextResponse } from "next/server";
import { updateSession, PROFILE_HEADER, ACTOR_HEADER, PORTAL_BASE_HEADER } from "@/lib/supabase/middleware";
import { DEMO_HEADER, STUDIO_DEMO_PREFIX, STUDIO_PROFILE, studioDemoPath } from "@/lib/demo/studio-profile";

export async function proxy(request: NextRequest) {
  // zz-* are local prototypes and test pages: never served on the live site.
  const path = request.nextUrl.pathname;
  if (process.env.NODE_ENV === "production" && (path.startsWith("/zz-") || path.startsWith("/api/zz-"))) {
    return new NextResponse("Not found", { status: 404 });
  }
  if (process.env.NODE_ENV !== "production") {
    const demo = studioDemo(request);
    if (demo) return demo;
  }
  return updateSession(request);
}

/**
 * Local AI Studio demo (dev only): /zz-ai-studio runs the real AI Studio pages as a sample
 * brand. No sign-in; the request carries the demo brand, and the database client reads
 * and writes the in-memory demo store instead of Supabase (lib/supabase/server.ts).
 */
function studioDemo(request: NextRequest): NextResponse | null {
  const path = request.nextUrl.pathname;
  let fromDemo = false;
  try {
    fromDemo = new URL(request.headers.get("referer") ?? "").pathname.startsWith(STUDIO_DEMO_PREFIX);
  } catch {
    // no referer
  }
  // The real components open /brand/ai-studio/…, /brand/email-editor/… and
  // /brand/message-editor/…: from the demo, show the demo's copy instead.
  const mapped = fromDemo ? studioDemoPath(path) : null;
  if (mapped) {
    const url = request.nextUrl.clone();
    url.pathname = mapped;
    return NextResponse.redirect(url);
  }
  if (path !== STUDIO_DEMO_PREFIX && !path.startsWith(`${STUDIO_DEMO_PREFIX}/`)) return null;
  const h = new Headers(request.headers);
  h.delete(ACTOR_HEADER);
  h.delete(PORTAL_BASE_HEADER);
  h.set(PROFILE_HEADER, JSON.stringify(STUDIO_PROFILE));
  h.set(DEMO_HEADER, "ai-studio");
  return NextResponse.next({ request: { headers: h } });
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
