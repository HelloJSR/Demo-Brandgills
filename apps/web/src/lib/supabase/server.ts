import { createServerClient } from "@supabase/ssr";
import { cookies, headers } from "next/headers";

// Server Components / Server Actions / Route Handlers client.
// Reads/writes the Supabase auth cookies via Next's cookie store.
export async function createClient() {
  // Local AI Studio demo (/zz-ai-studio, dev only): the proxy marks those requests, and
  // they read and write the in-memory demo store, never Supabase.
  if (process.env.NODE_ENV !== "production" && (await headers()).get("x-bg-demo") === "ai-studio") {
    const { demoDb } = await import("@/lib/demo/store");
    return demoDb() as unknown as Awaited<ReturnType<typeof sessionClient>>;
  }
  return sessionClient();
}

async function sessionClient() {
  const cookieStore = await cookies();

  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) => {
              cookieStore.set(name, value, options);
            });
          } catch {
            // Called from a Server Component with no request context (e.g. during
            // static rendering) — safe to ignore because middleware refreshes
            // the session on every request anyway.
          }
        },
      },
    },
  );
}
