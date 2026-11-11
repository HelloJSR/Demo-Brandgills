import { type NextRequest, NextResponse } from "next/server";
import { updateSession } from "@/lib/supabase/middleware";

export async function proxy(request: NextRequest) {
  // zz-* are local prototypes and test pages: never served on the live site.
  const path = request.nextUrl.pathname;
  if (process.env.NODE_ENV === "production" && (path.startsWith("/zz-") || path.startsWith("/api/zz-"))) {
    return new NextResponse("Not found", { status: 404 });
  }
  return updateSession(request);
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
